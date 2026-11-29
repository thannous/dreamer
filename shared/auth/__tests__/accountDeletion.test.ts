import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { fetchJSON } from '@/shared/network/http';
import { requestAppleAuthorizationCode, signOut } from '@/shared/auth/auth';
import {
  finalizeAccountDeletion,
  requestAccountDeletion,
} from '@/shared/auth/accountDeletion';

jest.mock('@/shared/network/config', () => ({
  getApiBaseUrl: () => 'https://example.functions.supabase.co/api',
}));

jest.mock('@/shared/network/http', () => ({
  fetchJSON: jest.fn(),
}));

jest.mock('@/shared/auth/auth', () => ({
  requestAppleAuthorizationCode: jest.fn(),
  signOut: jest.fn(),
}));

const mockFetchJSON = jest.mocked(fetchJSON);
const mockSignOut = jest.mocked(signOut);
const mockRequestAppleAuthorizationCode = jest.mocked(requestAppleAuthorizationCode);

describe('requestAccountDeletion', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFetchJSON.mockReset();
    mockRequestAppleAuthorizationCode.mockReset();
  });

  it('issues a DELETE request against the account endpoint', async () => {
    mockFetchJSON.mockResolvedValue({ deleted: true });

    const result = await requestAccountDeletion();

    expect(result).toEqual({ deleted: true });
    expect(mockFetchJSON).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetchJSON.mock.calls[0];
    expect(url).toBe('https://example.functions.supabase.co/api/account');
    expect(options?.method).toBe('DELETE');
    // Destructive calls must not auto-retry.
    expect(options?.retries).toBe(0);
    expect(options?.body).toBeUndefined();
  });

  it('propagates backend and network errors', async () => {
    mockFetchJSON.mockRejectedValue(new Error('HTTP 500 Internal Server Error'));
    await expect(requestAccountDeletion()).rejects.toThrow('HTTP 500');
    expect(mockRequestAppleAuthorizationCode).not.toHaveBeenCalled();
  });

  // The server answers this for an Apple account whose sign-in token it never kept.
  const appleAuthorizationRequired = Object.assign(new Error('HTTP 409 Conflict'), {
    status: 409,
    body: { error: 'Apple authorization required', code: 'apple_authorization_required' },
  });

  it('asks Apple once more and sends that fresh authorization when the server kept no Apple token', async () => {
    mockFetchJSON.mockRejectedValueOnce(appleAuthorizationRequired).mockResolvedValueOnce({ deleted: true });
    mockRequestAppleAuthorizationCode.mockResolvedValue('fresh-code');

    await expect(requestAccountDeletion()).resolves.toEqual({ deleted: true });

    expect(mockRequestAppleAuthorizationCode).toHaveBeenCalledTimes(1);
    expect(mockFetchJSON).toHaveBeenCalledTimes(2);
    const [url, options] = mockFetchJSON.mock.calls[1];
    expect(url).toBe('https://example.functions.supabase.co/api/account');
    expect(options?.method).toBe('DELETE');
    expect(options?.retries).toBe(0);
    expect(options?.body).toEqual({ appleAuthorizationCode: 'fresh-code' });
  });

  it('stops when Apple gives no authorization code or the sheet is closed', async () => {
    mockFetchJSON.mockRejectedValue(appleAuthorizationRequired);
    mockRequestAppleAuthorizationCode.mockResolvedValueOnce(undefined);
    await expect(requestAccountDeletion()).rejects.toBe(appleAuthorizationRequired);

    const canceled = Object.assign(new Error('canceled'), { code: 'ERR_REQUEST_CANCELED' });
    mockRequestAppleAuthorizationCode.mockRejectedValueOnce(canceled);
    await expect(requestAccountDeletion()).rejects.toBe(canceled);
    expect(mockFetchJSON).toHaveBeenCalledTimes(2);
  });
});

describe('finalizeAccountDeletion', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('lets the app forget the account on the device, then signs out', async () => {
    const calls: string[] = [];
    const forgetLocalData = jest.fn(async (id: string) => { calls.push(`forget ${id}`); });
    mockSignOut.mockImplementation(async () => {
      calls.push('signOut');
    });

    await finalizeAccountDeletion('user-1', forgetLocalData);

    expect(calls).toEqual(['forget user-1', 'signOut']);
  });

  it('signs out when the app has nothing of its own to forget', async () => {
    mockSignOut.mockResolvedValue(undefined);

    await finalizeAccountDeletion('user-1');

    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it('still signs out when the cleanup fails', async () => {
    mockSignOut.mockResolvedValue(undefined);

    await finalizeAccountDeletion('user-1', async () => { throw new Error('sqlite busy'); });

    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it('surfaces sign-out failures', async () => {
    mockSignOut.mockRejectedValue(new Error('sign out failed'));

    await expect(finalizeAccountDeletion('user-1', async () => undefined)).rejects.toThrow('sign out failed');
  });
});
