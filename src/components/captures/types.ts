import type { CaptureEventPayload, CaptureTierConfig } from '../../shared/index.js';

export interface CaptureAnimationProps {
  event: CaptureEventPayload;
  tierConfig: CaptureTierConfig;
}
