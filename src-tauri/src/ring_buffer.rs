//! Lock-free SPSC and bounded MPMC ring buffers for real-time audio and telemetry.
//! Zero mutexes, zero heap allocation during push/pop, cache-line aligned indices.

use std::cell::UnsafeCell;
use std::mem::MaybeUninit;
use std::sync::atomic::{AtomicUsize, Ordering};

#[repr(align(64))]
struct CachePadded<T>(T);

/// Fixed-capacity, power-of-two lock-free Single-Producer Single-Consumer ring buffer.
pub struct SpscRingBuffer<T, const N: usize> {
    buffer: [UnsafeCell<MaybeUninit<T>>; N],
    head: CachePadded<AtomicUsize>,
    tail: CachePadded<AtomicUsize>,
}

unsafe impl<T: Send, const N: usize> Send for SpscRingBuffer<T, N> {}
unsafe impl<T: Send, const N: usize> Sync for SpscRingBuffer<T, N> {}

impl<T, const N: usize> SpscRingBuffer<T, N> {
    pub fn new() -> Self {
        assert!(N.is_power_of_two() && N >= 2, "SPSC capacity must be a power of two >= 2");
        Self {
            buffer: std::array::from_fn(|_| UnsafeCell::new(MaybeUninit::uninit())),
            head: CachePadded(AtomicUsize::new(0)),
            tail: CachePadded(AtomicUsize::new(0)),
        }
    }

    #[inline]
    pub fn push(&self, value: T) -> Result<(), T> {
        let head = self.head.0.load(Ordering::Relaxed);
        let next_head = (head + 1) & (N - 1);
        if next_head == self.tail.0.load(Ordering::Acquire) {
            return Err(value);
        }
        unsafe {
            (*self.buffer[head].get()).write(value);
        }
        self.head.0.store(next_head, Ordering::Release);
        Ok(())
    }

    #[inline]
    pub fn pop(&self) -> Option<T> {
        let tail = self.tail.0.load(Ordering::Relaxed);
        if tail == self.head.0.load(Ordering::Acquire) {
            return None;
        }
        let value = unsafe { (*self.buffer[tail].get()).assume_init_read() };
        self.tail.0.store((tail + 1) & (N - 1), Ordering::Release);
        Ok::<T, ()>(value).ok()
    }

    #[inline]
    pub fn len(&self) -> usize {
        let head = self.head.0.load(Ordering::Acquire);
        let tail = self.tail.0.load(Ordering::Acquire);
        head.wrapping_sub(tail) & (N - 1)
    }

    #[inline]
    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }
}

impl<T, const N: usize> Drop for SpscRingBuffer<T, N> {
    fn drop(&mut self) {
        while self.pop().is_some() {}
    }
}

/// Vyukov bounded lock-free Multi-Producer Multi-Consumer (MPMC) ring buffer.
struct MpmcSlot<T> {
    sequence: AtomicUsize,
    data: UnsafeCell<MaybeUninit<T>>,
}

pub struct MpmcRingBuffer<T, const N: usize> {
    slots: [MpmcSlot<T>; N],
    enqueue_pos: CachePadded<AtomicUsize>,
    dequeue_pos: CachePadded<AtomicUsize>,
}

unsafe impl<T: Send, const N: usize> Send for MpmcRingBuffer<T, N> {}
unsafe impl<T: Send, const N: usize> Sync for MpmcRingBuffer<T, N> {}

impl<T, const N: usize> MpmcRingBuffer<T, N> {
    pub fn new() -> Self {
        assert!(N.is_power_of_two() && N >= 2, "MPMC capacity must be a power of two >= 2");
        Self {
            slots: std::array::from_fn(|i| MpmcSlot {
                sequence: AtomicUsize::new(i),
                data: UnsafeCell::new(MaybeUninit::uninit()),
            }),
            enqueue_pos: CachePadded(AtomicUsize::new(0)),
            dequeue_pos: CachePadded(AtomicUsize::new(0)),
        }
    }

    pub fn push(&self, value: T) -> Result<(), T> {
        let mask = N - 1;
        let mut pos = self.enqueue_pos.0.load(Ordering::Relaxed);
        loop {
            let slot = &self.slots[pos & mask];
            let seq = slot.sequence.load(Ordering::Acquire);
            let diff = seq as isize - pos as isize;
            if diff == 0 {
                match self.enqueue_pos.0.compare_exchange_weak(
                    pos,
                    pos.wrapping_add(1),
                    Ordering::Relaxed,
                    Ordering::Relaxed,
                ) {
                    Ok(_) => {
                        unsafe {
                            (*slot.data.get()).write(value);
                        }
                        slot.sequence.store(pos.wrapping_add(1), Ordering::Release);
                        return Ok(());
                    }
                    Err(updated) => pos = updated,
                }
            } else if diff < 0 {
                return Err(value);
            } else {
                pos = self.enqueue_pos.0.load(Ordering::Relaxed);
            }
        }
    }

    pub fn pop(&self) -> Option<T> {
        let mask = N - 1;
        let mut pos = self.dequeue_pos.0.load(Ordering::Relaxed);
        loop {
            let slot = &self.slots[pos & mask];
            let seq = slot.sequence.load(Ordering::Acquire);
            let diff = seq as isize - pos.wrapping_add(1) as isize;
            if diff == 0 {
                match self.dequeue_pos.0.compare_exchange_weak(
                    pos,
                    pos.wrapping_add(1),
                    Ordering::Relaxed,
                    Ordering::Relaxed,
                ) {
                    Ok(_) => {
                        let value = unsafe { (*slot.data.get()).assume_init_read() };
                        slot.sequence.store(pos.wrapping_add(N), Ordering::Release);
                        return Some(value);
                    }
                    Err(updated) => pos = updated,
                }
            } else if diff < 0 {
                return None;
            } else {
                pos = self.dequeue_pos.0.load(Ordering::Relaxed);
            }
        }
    }
}

impl<T, const N: usize> Drop for MpmcRingBuffer<T, N> {
    fn drop(&mut self) {
        while self.pop().is_some() {}
    }
}
