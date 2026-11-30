import { describe, expect, it } from 'vitest';

import {
  classifyEmergencyAlertSeverity,
  extractEmergencyAlertTitle,
  isEmergencyAlertMessage,
} from '../emergencyAlerts';

describe('emergencyAlerts helpers', () => {
  it('detects Indian NDMA / DoT Cell Broadcast alerts', () => {
    expect(
      isEmergencyAlertMessage(
        'NDMAEW',
        'This is a SAMPLE TESTING MESSAGE sent through Cell Broadcasting System by Department of Telecommunication, Government of India.'
      )
    ).toBe(true);

    expect(
      isEmergencyAlertMessage(
        'AX-SACHET-G',
        'Heavy rainfall warning issued by SDMA. Stay indoors and avoid low-lying areas.'
      )
    ).toBe(true);
  });

  it('detects Wireless / Extreme / Severe emergency alerts in body', () => {
    expect(
      isEmergencyAlertMessage(
        'ALERT',
        'Extreme Alert: Flash flood warning in your area until 10:30 PM. Take shelter immediately.'
      )
    ).toBe(true);

    expect(
      isEmergencyAlertMessage(
        'CellBroadcast',
        'Emergency Alert: Severe weather expected tonight.'
      )
    ).toBe(true);
  });

  it('ignores normal bank transaction alerts and promotional SMS', () => {
    expect(
      isEmergencyAlertMessage(
        'JM-KOTAKB-S',
        'Transaction Alert: Rs 450.00 debited from your A/c XX1234 via UPI.'
      )
    ).toBe(false);

    expect(
      isEmergencyAlertMessage(
        'AX-HDFCBK-S',
        'Security Alert: Your OTP is 492011. Do not share with anyone.'
      )
    ).toBe(false);
  });

  it('classifies alert severity and extracts title cleanly', () => {
    expect(
      classifyEmergencyAlertSeverity(
        'NDMAEW',
        'Sample testing message sent through Cell Broadcasting System.'
      )
    ).toBe('test');

    expect(
      classifyEmergencyAlertSeverity(
        'WEA',
        'Extreme Alert: Earthquake detected nearby. Drop, cover, and hold on.'
      )
    ).toBe('extreme');

    expect(
      extractEmergencyAlertTitle(
        'NDMAEW',
        'Severe Alert: Cyclone warning along coastal districts.'
      )
    ).toBe('Severe Alert');
  });
});
