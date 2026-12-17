use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard};

use crate::database::StoreError;
use crate::features::accounts::usage::repository::{UsageCount, UsageRepository};

pub const USAGE_FLUSH_INTERVAL_SECONDS: u64 = 60;

#[derive(Default)]
pub struct UsageRecorder {
    pending: Mutex<HashMap<(i64, i64), u32>>,
}

impl UsageRecorder {
    fn pending(&self) -> MutexGuard<'_, HashMap<(i64, i64), u32>> {
        self.pending
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn record_request(&self, api_key_id: i64, hour_index: i64) {
        let mut pending = self.pending();
        let count = pending.entry((api_key_id, hour_index)).or_insert(0);
        *count = count.saturating_add(1);
    }

    pub fn drain_pending(&self) -> Vec<UsageCount> {
        let mut pending = self.pending();
        pending
            .drain()
            .map(|((api_key_id, hour_index), request_count)| UsageCount {
                api_key_id,
                hour_index,
                request_count,
            })
            .collect()
    }

    pub async fn flush_to(&self, usage: &dyn UsageRepository) -> Result<u64, StoreError> {
        let batch = self.drain_pending();
        if batch.is_empty() {
            return Ok(0);
        }
        usage.upsert(&batch).await?;
        Ok(u64::try_from(batch.len()).unwrap_or(u64::MAX))
    }
}

pub fn spawn_usage_flusher(recorder: Arc<UsageRecorder>, usage: Arc<dyn UsageRepository>) {
    tokio::spawn(async move {
        let mut ticker =
            tokio::time::interval(std::time::Duration::from_secs(USAGE_FLUSH_INTERVAL_SECONDS));
        loop {
            ticker.tick().await;
            if let Err(e) = recorder.flush_to(usage.as_ref()).await {
                tracing::error!(stage = "usage_flush", error = %e);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn usage(api_key_id: i64, hour_index: i64, request_count: u32) -> UsageCount {
        UsageCount {
            api_key_id,
            hour_index,
            request_count,
        }
    }

    #[test]
    fn repeated_requests_accumulate_into_one_pending_row() {
        let recorder = UsageRecorder::default();
        for _ in 0..5 {
            recorder.record_request(1, 100);
        }
        let drained = recorder.drain_pending();
        assert_eq!(drained.len(), 1);
        assert_eq!(drained[0], usage(1, 100, 5));
    }

    #[test]
    fn different_api_keys_and_hours_are_separate_rows() {
        let recorder = UsageRecorder::default();
        recorder.record_request(1, 100);
        recorder.record_request(2, 100);
        recorder.record_request(1, 101);
        let mut drained = recorder.drain_pending();
        drained.sort_unstable_by_key(|count| (count.api_key_id, count.hour_index));
        assert_eq!(
            drained,
            vec![usage(1, 100, 1), usage(1, 101, 1), usage(2, 100, 1)]
        );
    }

    #[test]
    fn draining_empties_the_recorder() {
        let recorder = UsageRecorder::default();
        recorder.record_request(1, 100);
        assert_eq!(recorder.drain_pending().len(), 1);
        assert!(recorder.drain_pending().is_empty());
    }

    #[test]
    fn counts_recorded_after_a_drain_start_from_zero_again() {
        let recorder = UsageRecorder::default();
        recorder.record_request(1, 100);
        recorder.drain_pending();
        recorder.record_request(1, 100);
        assert_eq!(recorder.drain_pending(), vec![usage(1, 100, 1)]);
    }
}
