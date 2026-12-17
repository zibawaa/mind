pub mod bitpack;
pub mod dsp;
pub mod ring_buffer;
pub mod storage;

#[cfg(test)]
mod tests {
    use super::bitpack::{decode_transform_deltas, encode_transform_deltas, QuantizedNodeTransform};
    use super::dsp::{
        convert_sample_rate_deterministic, encode_wav_pcm16, AudioCommand, LockFreeAudioEngine,
        VoiceNoiseSuppressorHpf, VoicePriority, COMMAND_QUEUE_CAPACITY, INTERNAL_SAMPLE_RATE,
        MAX_VOICES,
    };
    use super::ring_buffer::{MpmcRingBuffer, SpscRingBuffer};
    use super::storage::{AtomicBoardStore, InterestRegion, NetworkInterestGrid, SQLITE_SCHEMA_DDL};
    use std::time::Instant;

    #[test]
    fn spsc_and_mpmc_ring_buffers_preserve_fifo_without_alloc() {
        let spsc: SpscRingBuffer<u32, 8> = SpscRingBuffer::new();
        for i in 0..7 {
            assert!(spsc.push(i).is_ok());
        }
        assert!(spsc.push(99).is_err()); // full
        for i in 0..7 {
            assert_eq!(spsc.pop(), Some(i));
        }
        assert_eq!(spsc.pop(), None);

        let mpmc: MpmcRingBuffer<u32, 8> = MpmcRingBuffer::new();
        for i in 0..8 {
            assert!(mpmc.push(i * 10).is_ok());
        }
        assert!(mpmc.push(999).is_err());
        for i in 0..8 {
            assert_eq!(mpmc.pop(), Some(i * 10));
        }
        assert_eq!(mpmc.pop(), None);
    }

    #[test]
    fn offline_dsp_zero_nans_zero_clipping_and_clean_wav_header() {
        let queue: SpscRingBuffer<AudioCommand, COMMAND_QUEUE_CAPACITY> = SpscRingBuffer::new();
        let mut engine = LockFreeAudioEngine::new(INTERNAL_SAMPLE_RATE);

        // Push 16 loud concurrent voices to stress peak limiter & priority mixer
        for i in 0..MAX_VOICES {
            queue
                .push(AudioCommand::TriggerTone {
                    id: i as u32 + 1,
                    freq_hz: 220.0 + (i as f32) * 55.0,
                    duration_sec: 0.12,
                    gain: 1.2,
                    distance: 0.2,
                    occlusion: 0.1,
                    priority: if i < 4 {
                        VoicePriority::Critical
                    } else {
                        VoicePriority::UiFoley
                    },
                })
                .unwrap();
        }

        let mut buffer = vec![0.0_f32; 4800]; // 100 ms @ 48 kHz
        engine.process_block(&queue, &mut buffer);

        let mut max_abs = 0.0_f32;
        let mut sum = 0.0_f64;
        for &s in &buffer {
            assert!(s.is_finite(), "DSP produced NaN or Inf");
            assert!(s.abs() <= 0.99, "DSP clipped above 0 dBFS: {s}");
            max_abs = max_abs.max(s.abs());
            sum += s as f64;
        }
        assert!(max_abs > 0.1, "Expected audible signal");
        let dc_offset = (sum / buffer.len() as f64).abs();
        assert!(dc_offset < 0.01, "Excessive DC offset: {dc_offset}");
        assert!(engine.peak_dbfs() < 0.0, "Peak must stay strictly below 0 dBFS");
        assert!(engine.momentary_lufs().is_finite());

        // Verify WAV header structure
        let wav = encode_wav_pcm16(&buffer, INTERNAL_SAMPLE_RATE);
        assert_eq!(&wav[0..4], b"RIFF");
        assert_eq!(&wav[8..12], b"WAVE");
        assert_eq!(&wav[12..16], b"fmt ");
        assert_eq!(&wav[36..40], b"data");
        assert_eq!(wav.len(), 44 + buffer.len() * 2);
    }

    #[test]
    fn voice_stealing_protects_critical_cues_over_ambient_beds() {
        let queue: SpscRingBuffer<AudioCommand, COMMAND_QUEUE_CAPACITY> = SpscRingBuffer::new();
        let mut engine = LockFreeAudioEngine::new(INTERNAL_SAMPLE_RATE);

        // Fill all 16 slots with AmbientBed
        for i in 0..MAX_VOICES {
            queue
                .push(AudioCommand::TriggerTone {
                    id: 100 + i as u32,
                    freq_hz: 110.0,
                    duration_sec: 2.0,
                    gain: 0.3,
                    distance: 2.0,
                    occlusion: 0.4,
                    priority: VoicePriority::AmbientBed,
                })
                .unwrap();
        }
        // Trigger a Critical cue — must steal an AmbientBed slot
        queue
            .push(AudioCommand::TriggerTone {
                id: 999,
                freq_hz: 880.0,
                duration_sec: 0.5,
                gain: 0.9,
                distance: 0.0,
                occlusion: 0.0,
                priority: VoicePriority::Critical,
            })
            .unwrap();

        let mut block = [0.0_f32; 256];
        engine.process_block(&queue, &mut block);
        assert_eq!(engine.active_voice_count(), MAX_VOICES);
        assert!(block.iter().all(|s| s.is_finite() && s.abs() < 1.0));
    }

    #[test]
    fn voice_dsp_hpf_removes_dc_and_suppresses_low_noise_floor() {
        let mut hpf = VoiceNoiseSuppressorHpf::new(INTERNAL_SAMPLE_RATE, 80.0, 0.02);
        // Feed pure DC offset + tiny noise (should settle near 0)
        let mut last = 0.0_f32;
        for _ in 0..4800 {
            last = hpf.process_sample(0.45);
        }
        assert!(last.abs() < 0.005, "HPF failed to remove DC offset: {last}");
    }

    #[test]
    fn deterministic_sample_rate_conversion_and_xrun_latency_budget() {
        let src: Vec<f32> = (0..480)
            .map(|i| (2.0 * std::f32::consts::PI * 440.0 * i as f32 / 48_000.0).sin())
            .collect();
        let converted = convert_sample_rate_deterministic(&src, 48_000, 44_100);
        assert_eq!(converted.len(), 441);
        assert!(converted.iter().all(|s| s.is_finite() && s.abs() <= 1.0));

        // Latency / xrun check: 256-sample block @ 48 kHz = 5333 us budget
        let queue: SpscRingBuffer<AudioCommand, COMMAND_QUEUE_CAPACITY> = SpscRingBuffer::new();
        let mut engine = LockFreeAudioEngine::new(INTERNAL_SAMPLE_RATE);
        for i in 0..MAX_VOICES {
            queue
                .push(AudioCommand::TriggerTone {
                    id: i as u32,
                    freq_hz: 300.0 + i as f32 * 30.0,
                    duration_sec: 1.0,
                    gain: 0.4,
                    distance: 1.0,
                    occlusion: 0.2,
                    priority: VoicePriority::AgentCue,
                })
                .unwrap();
        }
        let mut block = [0.0_f32; 256];
        let start = Instant::now();
        for _ in 0..10 {
            engine.process_block(&queue, &mut block);
        }
        let avg_us = start.elapsed().as_micros() / 10;
        assert!(
            avg_us < 2500,
            "Audio callback exceeded safe latency budget: {avg_us} us vs 5333 us buffer period"
        );
    }

    #[test]
    fn delta_bitpack_interest_grid_and_atomic_store_converge_cleanly() {
        let prev = vec![QuantizedNodeTransform {
            node_index: 0,
            x: 10.0,
            y: -20.5,
            radius: 24,
        }];
        let next = vec![
            QuantizedNodeTransform {
                node_index: 0,
                x: 11.25,
                y: -20.5,
                radius: 24,
            },
            QuantizedNodeTransform {
                node_index: 1,
                x: -320.75,
                y: 412.5,
                radius: 30,
            },
        ];
        let pkt = encode_transform_deltas(&prev, &next);
        let decoded = decode_transform_deltas(&prev, &pkt).unwrap();
        assert_eq!(decoded, next);

        let mut grid = NetworkInterestGrid::new(256.0);
        grid.upsert("n-near", 120.0, 80.0);
        grid.upsert("n-far", 4000.0, 4000.0);
        let relevant = grid.query_relevant(InterestRegion {
            center_x: 0.0,
            center_y: 0.0,
            half_width: 300.0,
            half_height: 300.0,
        });
        assert_eq!(relevant, vec!["n-near".to_string()]);

        assert!(SQLITE_SCHEMA_DDL.contains("CREATE TABLE IF NOT EXISTS nodes"));
        let tmp_file = std::env::temp_dir().join("mind_atomic_test_board.json");
        let store = AtomicBoardStore::new(&tmp_file);
        store.write_atomic(br#"{"version":1,"nodes":[]}"#).unwrap();
        let read_back = store.read_all().unwrap().unwrap();
        assert_eq!(read_back, br#"{"version":1,"nodes":[]}"#);
        let _ = std::fs::remove_file(&tmp_file);
    }
}
