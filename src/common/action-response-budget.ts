import { PayloadTooLargeException } from '@nestjs/common';

export const DEFAULT_ACTION_READ_BUDGET_BYTES = 64 * 1024;

/**
 * Enforces an explicit serialized response byte budget for Agent Actions
 * so large time-series or RAG payloads do not overflow the runtime context window.
 */
export function assertActionReadBudget<T>(
  payload: T,
  guidance = '响应超出上下文预算，请缩小日期范围、关闭明细序列或调小 topK 后重试',
  maxBytes = DEFAULT_ACTION_READ_BUDGET_BYTES,
): T {
  const bytes = Buffer.byteLength(JSON.stringify(payload), 'utf8');
  if (bytes > maxBytes) {
    throw new PayloadTooLargeException({
      statusCode: 413,
      code: 'ACTION_RESPONSE_BUDGET_EXCEEDED',
      message: guidance,
      actualBytes: bytes,
      maxBytes,
    });
  }
  return payload;
}
