export const CANCELLATION_REFUND_CUTOFF_HOURS = 24;
export const RESCHEDULE_CUTOFF_HOURS = 24;

export const CANCELLATION_POLICY_TEXT =
  `Cancel at least ${CANCELLATION_REFUND_CUTOFF_HOURS} hours before lesson start for a full refund. ` +
  `Cancellations inside ${CANCELLATION_REFUND_CUTOFF_HOURS} hours are non-refundable. ` +
  `Lessons cannot be cancelled after start time.`;

export const RESCHEDULE_POLICY_TEXT =
  `Rescheduling closes ${RESCHEDULE_CUTOFF_HOURS} hours before lesson start. ` +
  `Lessons cannot be rescheduled after start time.`;
