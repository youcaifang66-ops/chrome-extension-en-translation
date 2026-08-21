import {
  createUserFacingError,
  LatestTranslationSchema,
  TranslationSessionSchema,
  type ExtractedArticle,
  type ExtensionMessage,
  type LatestTranslation,
  type TranslationSession,
  type UserFacingError,
} from '../shared';
import type { GatewayStreamEvent, TranslationGatewayClient } from './translationGatewayClient';

export const ACTIVE_TRANSLATION_SESSION_KEY = 'activeTranslationSession';
export const LATEST_TRANSLATION_KEY = 'latestTranslation';

export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set(values: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
}

export interface ContentExtractor {
  extract(tabId: number, sessionId: string): Promise<ExtractedArticle>;
}

export interface TranslationSessionCoordinatorOptions {
  contentExtractor: ContentExtractor;
  gatewayClient: TranslationGatewayClient;
  sessionStore: KeyValueStore;
  localStore: KeyValueStore;
  broadcast: (message: ExtensionMessage) => void;
  createSessionId?: () => string;
  now?: () => string;
}

export interface RestoredTranslationState {
  session: TranslationSession | null;
  result: LatestTranslation | null;
}

export class ContentExtractionError extends Error {
  constructor(
    readonly reason: 'invalid-page-url' | 'article-not-found' | 'bridge-unavailable',
    options?: ErrorOptions,
  ) {
    super('Article extraction was not completed.', options);
    this.name = 'ContentExtractionError';
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

export class TranslationSessionCoordinator {
  private readonly activeSessions = new Map<string, AbortController>();
  private readonly createSessionId: () => string;
  private readonly now: () => string;

  constructor(private readonly options: TranslationSessionCoordinatorOptions) {
    this.createSessionId = options.createSessionId ?? (() => crypto.randomUUID());
    this.now = options.now ?? (() => new Date().toISOString());
  }

  async start(tabId: number): Promise<void> {
    const existing = await this.readStoredSession();
    if (existing && this.activeSessions.has(existing.sessionId)) {
      return;
    }

    const sessionId = this.createSessionId();
    const timestamp = this.now();
    const session: TranslationSession = {
      sessionId,
      tabId,
      status: 'extracting',
      accumulatedMarkdown: '',
      startedAt: timestamp,
      updatedAt: timestamp,
    };
    const abortController = new AbortController();
    this.activeSessions.set(sessionId, abortController);
    await this.persistSession(session);
    const latestResult = await this.readLatestResult();
    this.options.broadcast({
      type: 'translation/state',
      payload: { session, result: latestResult ?? null },
    });
    this.options.broadcast({ type: 'extraction/progress', payload: { sessionId, phase: 'starting' } });

    try {
      this.options.broadcast({ type: 'extraction/progress', payload: { sessionId, phase: 'parsing' } });
      const article = await this.options.contentExtractor.extract(tabId, sessionId);
      await this.requireActiveSession(sessionId);
      await this.persistSession({ ...session, article, updatedAt: this.now() });
      this.options.broadcast({ type: 'extraction/completed', payload: { sessionId, article } });

      let current = await this.requireActiveSession(sessionId);
      current = { ...current, status: 'translating', updatedAt: this.now() };
      await this.persistSession(current);
      this.options.broadcast({ type: 'translation/started', payload: { sessionId } });

      let hasTerminalEvent = false;
      for await (const event of this.options.gatewayClient.stream(article, abortController.signal)) {
        await this.handleGatewayEvent(sessionId, event);
        hasTerminalEvent ||= event.type === 'translation/completed' || event.type === 'translation/failed';
      }

      if (!hasTerminalEvent && this.activeSessions.has(sessionId)) {
        await this.fail(sessionId, createUserFacingError('translation-unavailable'));
      }
    } catch (error) {
      const userFacingError = isAbortError(error)
        ? createUserFacingError('translation-cancelled')
        : error instanceof ContentExtractionError
          ? createUserFacingError(
              error.reason === 'article-not-found'
                ? 'article-not-found'
                : error.reason === 'bridge-unavailable'
                  ? 'extraction-unavailable'
                  : 'unsupported-page',
            )
          : createUserFacingError('translation-unavailable');
      await this.fail(sessionId, userFacingError);
    }
  }

  async cancel(sessionId: string): Promise<void> {
    const controller = this.activeSessions.get(sessionId);
    if (!controller) {
      return;
    }

    controller.abort();
    await this.fail(sessionId, createUserFacingError('translation-cancelled'));
  }

  async restoreState(): Promise<RestoredTranslationState> {
    const [storedSession, result] = await Promise.all([
      this.readStoredSession(),
      this.readLatestResult(),
    ]);

    if (storedSession && ['failed', 'cancelled'].includes(storedSession.status)) {
      return { session: storedSession, result: result ?? null };
    }

    if (storedSession && !this.activeSessions.has(storedSession.sessionId)) {
      const failedSession: TranslationSession = {
        ...storedSession,
        status: 'failed',
        error: createUserFacingError('unknown-error'),
        updatedAt: this.now(),
      };
      await this.persistSession(failedSession);
      return {
        result: result ?? null,
        session: failedSession,
      };
    }

    return { session: storedSession ?? null, result: result ?? null };
  }

  private async handleGatewayEvent(sessionId: string, event: GatewayStreamEvent): Promise<void> {
    if (event.type === 'translation/started') {
      return;
    }

    if (event.type === 'translation/delta') {
      const current = await this.requireActiveSession(sessionId);
      const updated = {
        ...current,
        status: 'streaming' as const,
        accumulatedMarkdown: `${current.accumulatedMarkdown}${event.delta}`,
        updatedAt: this.now(),
      };
      await this.persistSession(updated);
      this.options.broadcast({ type: 'translation/delta', payload: { sessionId, delta: event.delta } });
      return;
    }

    if (event.type === 'translation/failed') {
      await this.fail(sessionId, event.error);
      return;
    }

    await this.complete(sessionId, event.result);
  }

  private async complete(sessionId: string, result: LatestTranslation): Promise<void> {
    if (!this.activeSessions.has(sessionId)) {
      return;
    }

    await this.options.localStore.set({ [LATEST_TRANSLATION_KEY]: result });
    await this.options.sessionStore.remove(ACTIVE_TRANSLATION_SESSION_KEY);
    this.activeSessions.delete(sessionId);
    this.options.broadcast({ type: 'translation/completed', payload: { sessionId, result } });
  }

  private async fail(sessionId: string, error: UserFacingError): Promise<void> {
    if (!this.activeSessions.has(sessionId)) {
      return;
    }

    const current = await this.readStoredSession();
    this.activeSessions.delete(sessionId);
    if (error.code === 'translation-cancelled' || current?.sessionId !== sessionId) {
      await this.options.sessionStore.remove(ACTIVE_TRANSLATION_SESSION_KEY);
    } else {
      const failedSession: TranslationSession = {
        ...current,
        status: 'failed',
        error,
        updatedAt: this.now(),
      };
      await this.persistSession(failedSession);
      const latestResult = await this.readLatestResult();
      this.options.broadcast({
        type: 'translation/state',
        payload: { session: failedSession, result: latestResult ?? null },
      });
    }
    this.options.broadcast({ type: 'translation/failed', payload: { sessionId, error } });
  }

  private async requireActiveSession(sessionId: string): Promise<TranslationSession> {
    const session = await this.options.sessionStore.get<TranslationSession>(ACTIVE_TRANSLATION_SESSION_KEY);
    if (!session || session.sessionId !== sessionId || !this.activeSessions.has(sessionId)) {
      throw new DOMException('The translation session was cancelled.', 'AbortError');
    }

    return session;
  }

  private async persistSession(session: TranslationSession): Promise<void> {
    await this.options.sessionStore.set({ [ACTIVE_TRANSLATION_SESSION_KEY]: session });
  }

  private async readStoredSession(): Promise<TranslationSession | undefined> {
    const value = await this.options.sessionStore.get<unknown>(ACTIVE_TRANSLATION_SESSION_KEY);
    if (value === undefined) {
      return undefined;
    }

    const parsed = TranslationSessionSchema.safeParse(value);
    if (!parsed.success) {
      await this.options.sessionStore.remove(ACTIVE_TRANSLATION_SESSION_KEY);
      return undefined;
    }

    return parsed.data;
  }

  private async readLatestResult(): Promise<LatestTranslation | undefined> {
    const value = await this.options.localStore.get<unknown>(LATEST_TRANSLATION_KEY);
    if (value === undefined) {
      return undefined;
    }

    const parsed = LatestTranslationSchema.safeParse(value);
    if (!parsed.success) {
      await this.options.localStore.remove(LATEST_TRANSLATION_KEY);
      return undefined;
    }

    return parsed.data;
  }
}
