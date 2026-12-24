import { registerTaskAsync } from 'expo-notifications';
import { defineTask } from 'expo-task-manager';
import { DICTATE_DREAM_ACTION_ID, DREAM_CAPTURE_BACKGROUND_TASK } from '../dreamCapture';
import { captureDreamFromNotificationResponse } from '../dreamInbox';
import { registerDreamCaptureBackgroundTask } from '../dreamTask';

jest.mock('../backgroundTaskManager', () => jest.requireActual('../backgroundTaskManager.android'));
jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));
jest.mock('expo-notifications', () => ({ registerTaskAsync: jest.fn() }));
jest.mock('../dreamInbox', () => ({ captureDreamFromNotificationResponse: jest.fn() }));

describe('Android reminder replies', () => {
  it('defines the task at startup so a headless run can save the reply', async () => {
    expect(defineTask).toHaveBeenCalledWith(DREAM_CAPTURE_BACKGROUND_TASK, expect.any(Function));
    const handler = jest.mocked(defineTask).mock.calls[0][1];
    const reply = { actionIdentifier: DICTATE_DREAM_ACTION_ID, userText: 'A green field' };
    await handler({
      data: reply,
      error: null,
      executionInfo: { eventId: 'reply-1', taskName: DREAM_CAPTURE_BACKGROUND_TASK },
    });
    expect(captureDreamFromNotificationResponse).toHaveBeenCalledWith(reply);
  });

  it('registers the task only once when the app returns to the foreground', async () => {
    await registerDreamCaptureBackgroundTask();
    await registerDreamCaptureBackgroundTask();
    expect(registerTaskAsync).toHaveBeenCalledWith(DREAM_CAPTURE_BACKGROUND_TASK);
    expect(registerTaskAsync).toHaveBeenCalledTimes(1);
  });
});
