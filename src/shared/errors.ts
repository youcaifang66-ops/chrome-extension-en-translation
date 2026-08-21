import { z } from 'zod';

export const TranslationErrorCodeSchema = z.enum([
  'unsupported-page',
  'article-not-found',
  'extraction-unavailable',
  'translation-unavailable',
  'invalid-translation-format',
  'translation-cancelled',
  'unknown-error',
]);

export const UserFacingErrorSchema = z.object({
  code: TranslationErrorCodeSchema,
  message: z.string().trim().min(1),
  retryable: z.boolean(),
});

export type TranslationErrorCode = z.infer<typeof TranslationErrorCodeSchema>;
export type UserFacingError = z.infer<typeof UserFacingErrorSchema>;

const ERROR_MESSAGES: Record<TranslationErrorCode, Omit<UserFacingError, 'code'>> = {
  'unsupported-page': {
    message: '当前页面暂不支持翻译，请打开一个英文网页文章后重试。',
    retryable: false,
  },
  'article-not-found': {
    message: '未识别到可翻译的文章正文，请打开一篇英文文章后重试。',
    retryable: true,
  },
  'extraction-unavailable': {
    message: '暂时无法读取当前网页，请刷新页面后重试。',
    retryable: true,
  },
  'translation-unavailable': {
    message: '翻译服务暂不可用，请稍后重试。',
    retryable: true,
  },
  'invalid-translation-format': {
    message: '译文格式异常，本次翻译未保存。',
    retryable: true,
  },
  'translation-cancelled': {
    message: '翻译已取消。',
    retryable: true,
  },
  'unknown-error': {
    message: '发生未知错误，请稍后重试。',
    retryable: true,
  },
};

export function createUserFacingError(code: TranslationErrorCode): UserFacingError {
  return {
    code,
    ...ERROR_MESSAGES[code],
  };
}
