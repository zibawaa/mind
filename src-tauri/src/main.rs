use mind_core::dsp::{AudioCommand, LockFreeAudioEngine, VoicePriority, COMMAND_QUEUE_CAPACITY, INTERNAL_SAMPLE_RATE};
use mind_core::ring_buffer::SpscRingBuffer;

fn main() {
    let queue: SpscRingBuffer<AudioCommand, COMMAND_QUEUE_CAPACITY> = SpscRingBuffer::new();
    let mut engine = LockFreeAudioEngine::new(INTERNAL_SAMPLE_RATE);
    let _ = queue.push(AudioCommand::TriggerTone {
        id: 1,
        freq_hz: 528.0,
        duration_sec: 0.15,
        gain: 0.5,
        distance: 0.5,
        occlusion: 0.1,
        priority: VoicePriority::AgentCue,
    });
    let mut buf = [0.0_f32; 256];
    engine.process_block(&queue, &mut buf);
    println!(
        "mind-backend ready | rate={}Hz | active_voices={} | lufs={:.2} | peak={:.2}dBFS",
        INTERNAL_SAMPLE_RATE,
        engine.active_voice_count(),
        engine.momentary_lufs(),
        engine.peak_dbfs()
    );
}
