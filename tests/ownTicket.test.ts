import { describe, expect, it } from 'vitest';
import { blankOwnTicket, validateOwnTicket } from '../src/lib/ownTicket';

const token = 'a'.repeat(64);
const now = new Date('2026-12-12T15:00:00Z');

describe('validateOwnTicket', () => {
  it('makes a ready-to-save ticket and cleans spaces', () => {
    const { errors, row } = validateOwnTicket({ ...blankOwnTicket(), name: ' Ruth ', facility: ' Oak Court ', question: ' How do I make the text bigger? ', device: 'iphone' }, now, token);
    expect(errors).toEqual({});
    expect(row).toEqual({
      token,
      status: 'new',
      requester_name: 'Ruth',
      facility: 'Oak Court',
      requester_email: null,
      device: 'iphone',
      urgency: 'whenever',
      question: 'How do I make the text bigger?',
      owner_notified_at: '2026-12-12T15:00:00.000Z',
    });
  });
  it('explains every problem in plain words', () => {
    const { errors, row } = validateOwnTicket({ ...blankOwnTicket(), email: 'not-an-email', question: 'hi' }, now, token);
    expect(row).toBeNull();
    expect(Object.keys(errors).sort()).toEqual(['email', 'name', 'question']);
  });
  it('keeps device and urgency to the allowed list', () => {
    const { row } = validateOwnTicket({ ...blankOwnTicket(), name: 'Me', question: 'Bring a charger', device: 'toaster', urgency: 'now' }, now, token);
    expect(row?.device).toBe('not_sure');
    expect(row?.urgency).toBe('whenever');
  });
  it('makes a long private token by default', () => {
    const { row } = validateOwnTicket({ ...blankOwnTicket(), name: 'Me', question: 'Bring a charger' });
    expect(row?.token).toMatch(/^[0-9a-f]{64}$/);
  });
});
