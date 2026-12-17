//! Delta Bitpacking & Quantization (strict constraints) — wire-compatible with TypeScript.

pub const QUANT_SCALE: f32 = 4.0;
pub const WORLD_MIN: f32 = -8192.0;
pub const WORLD_MAX: f32 = 8191.75;
const PACKET_MAGIC: u8 = 0x4d;
const PACKET_VERSION: u8 = 0x01;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct QuantizedNodeTransform {
    pub node_index: u16,
    pub x: f32,
    pub y: f32,
    pub radius: u8,
}

pub fn quantize_coord(v: f32) -> i16 {
    let clamped = if v.is_finite() {
        v.clamp(WORLD_MIN, WORLD_MAX)
    } else {
        0.0
    };
    (clamped * QUANT_SCALE).round() as i16
}

pub fn dequantize_coord(q: i16) -> f32 {
    q as f32 / QUANT_SCALE
}

pub fn encode_transform_deltas(
    prev: &[QuantizedNodeTransform],
    next: &[QuantizedNodeTransform],
) -> Vec<u8> {
    let mut out = Vec::with_capacity(4 + next.len() * 8);
    out.push(PACKET_MAGIC);
    out.push(PACKET_VERSION);
    out.extend_from_slice(&0u16.to_le_bytes());

    let mut written: u16 = 0;

    for item in next {
        let qx = quantize_coord(item.x);
        let qy = quantize_coord(item.y);
        let old = prev.iter().find(|p| p.node_index == item.node_index);

        let mut flags: u8 = 0;
        let mut x_abs = false;
        let mut y_abs = false;
        let mut dx: i8 = 0;
        let mut dy: i8 = 0;

        match old {
            None => {
                flags |= 0b0000_1111 | 0b0001_0000;
                x_abs = true;
                y_abs = true;
            }
            Some(p) => {
                let old_qx = quantize_coord(p.x);
                let old_qy = quantize_coord(p.y);
                if qx != old_qx {
                    let diff = qx as i32 - old_qx as i32;
                    if (-128..=127).contains(&diff) {
                        flags |= 0b0000_0001;
                        dx = diff as i8;
                    } else {
                        flags |= 0b0000_0011;
                        x_abs = true;
                    }
                }
                if qy != old_qy {
                    let diff = qy as i32 - old_qy as i32;
                    if (-128..=127).contains(&diff) {
                        flags |= 0b0000_0100;
                        dy = diff as i8;
                    } else {
                        flags |= 0b0000_1100;
                        y_abs = true;
                    }
                }
                if item.radius != p.radius {
                    flags |= 0b0001_0000;
                }
            }
        }

        if flags == 0 {
            continue;
        }

        out.extend_from_slice(&item.node_index.to_le_bytes());
        out.push(flags);
        if (flags & 0b0000_0001) != 0 {
            if x_abs {
                out.extend_from_slice(&qx.to_le_bytes());
            } else {
                out.push(dx as u8);
            }
        }
        if (flags & 0b0000_0100) != 0 {
            if y_abs {
                out.extend_from_slice(&qy.to_le_bytes());
            } else {
                out.push(dy as u8);
            }
        }
        if (flags & 0b0001_0000) != 0 {
            out.push(item.radius);
        }
        written = written.saturating_add(1);
    }

    let count_bytes = written.to_le_bytes();
    out[2] = count_bytes[0];
    out[3] = count_bytes[1];
    out
}

pub fn decode_transform_deltas(
    baseline: &[QuantizedNodeTransform],
    packet: &[u8],
) -> Result<Vec<QuantizedNodeTransform>, &'static str> {
    if packet.len() < 4 || packet[0] != PACKET_MAGIC || packet[1] != PACKET_VERSION {
        return Err("invalid delta packet header");
    }
    let count = u16::from_le_bytes([packet[2], packet[3]]) as usize;
    let mut offset = 4;
    let mut state = baseline.to_vec();

    for _ in 0..count {
        if offset + 3 > packet.len() {
            return Err("truncated delta record");
        }
        let node_index = u16::from_le_bytes([packet[offset], packet[offset + 1]]);
        offset += 2;
        let flags = packet[offset];
        offset += 1;

        let existing = state.iter().position(|n| n.node_index == node_index);
        let mut qx = existing.map(|i| quantize_coord(state[i].x)).unwrap_or(0);
        let mut qy = existing.map(|i| quantize_coord(state[i].y)).unwrap_or(0);
        let mut radius = existing.map(|i| state[i].radius).unwrap_or(24);

        if (flags & 0b0000_0001) != 0 {
            if (flags & 0b0000_0010) != 0 {
                if offset + 2 > packet.len() {
                    return Err("truncated abs x");
                }
                qx = i16::from_le_bytes([packet[offset], packet[offset + 1]]);
                offset += 2;
            } else {
                if offset + 1 > packet.len() {
                    return Err("truncated delta x");
                }
                qx = qx.saturating_add((packet[offset] as i8) as i16);
                offset += 1;
            }
        }
        if (flags & 0b0000_0100) != 0 {
            if (flags & 0b0000_1000) != 0 {
                if offset + 2 > packet.len() {
                    return Err("truncated abs y");
                }
                qy = i16::from_le_bytes([packet[offset], packet[offset + 1]]);
                offset += 2;
            } else {
                if offset + 1 > packet.len() {
                    return Err("truncated delta y");
                }
                qy = qy.saturating_add((packet[offset] as i8) as i16);
                offset += 1;
            }
        }
        if (flags & 0b0001_0000) != 0 {
            if offset + 1 > packet.len() {
                return Err("truncated radius");
            }
            radius = packet[offset];
            offset += 1;
        }

        let updated = QuantizedNodeTransform {
            node_index,
            x: dequantize_coord(qx),
            y: dequantize_coord(qy),
            radius,
        };
        if let Some(idx) = existing {
            state[idx] = updated;
        } else {
            state.push(updated);
        }
    }

    state.sort_by_key(|n| n.node_index);
    Ok(state)
}
