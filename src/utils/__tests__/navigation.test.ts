import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const routerMock = vi.hoisted(() => ({
  canDismiss: vi.fn(),
  dismiss: vi.fn(),
  canGoBack: vi.fn(),
  back: vi.fn(),
  replace: vi.fn(),
}));

vi.mock('expo-router', () => ({
  router: routerMock,
}));

import { navigateBackSafe } from '@/utils/navigation';

describe('navigateBackSafe', () => {
  beforeAll(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-28T00:00:00Z'));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.advanceTimersByTime(500);
  });

  it('prefers router.back and ignores rapid double-taps within 350ms', () => {
    routerMock.canDismiss.mockReturnValue(true);
    routerMock.canGoBack.mockReturnValue(true);

    navigateBackSafe();
    navigateBackSafe();

    expect(routerMock.back).toHaveBeenCalledTimes(1);
    expect(routerMock.dismiss).not.toHaveBeenCalled();

    vi.advanceTimersByTime(400);
    navigateBackSafe();
    expect(routerMock.back).toHaveBeenCalledTimes(2);
  });

  it('replaces to /(tabs) instead of calling dismiss when canGoBack is false even if canDismiss is true', () => {
    vi.advanceTimersByTime(400);
    routerMock.canDismiss.mockReturnValue(true);
    routerMock.canGoBack.mockReturnValue(false);

    navigateBackSafe();

    expect(routerMock.dismiss).not.toHaveBeenCalled();
    expect(routerMock.back).not.toHaveBeenCalled();
    expect(routerMock.replace).toHaveBeenCalledWith('/(tabs)');
  });

  it('replaces to /(tabs) when neither dismiss nor back history exists', () => {
    vi.advanceTimersByTime(400);
    routerMock.canDismiss.mockReturnValue(false);
    routerMock.canGoBack.mockReturnValue(false);

    navigateBackSafe();

    expect(routerMock.replace).toHaveBeenCalledWith('/(tabs)');
  });
});
