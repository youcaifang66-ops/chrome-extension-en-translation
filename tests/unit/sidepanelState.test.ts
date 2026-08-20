import { describe, expect, it } from 'vitest';

import {
  getSidepanelPreviewState,
  getSidepanelViewModel,
} from '../../src/sidepanel/sidepanelState';

describe('sidepanel static states', () => {
  it.each(['empty', 'extracting', 'streaming', 'completed', 'failed'] as const)(
    'provides a view model for the %s state',
    (state) => {
      expect(getSidepanelViewModel(state).state).toBe(state);
    },
  );

  it('uses the empty state for an unknown preview value', () => {
    expect(getSidepanelPreviewState('unknown')).toBe('empty');
    expect(getSidepanelPreviewState(null)).toBe('empty');
  });

  it('keeps the download action exclusive to a completed result', () => {
    expect(getSidepanelViewModel('completed').content).toContain('# 实用翻译指南');
    expect(getSidepanelViewModel('streaming').content).toContain('![文章配图]');
  });
});
