import { isValidEmail, lengthBetween } from './validators';
import { makeToken } from './token';

// A ticket the owner makes by hand: a question someone asked in person or by phone, or a to-do for the owner.
// It follows the same rules as the public form (and the database's check constraints), so it works the same way after.

export const devices = ['iphone', 'android', 'tablet', 'computer', 'not_sure'] as const;
export const urgencies = ['whenever', 'this_week', 'before_next_visit'] as const;

export type OwnTicketInput = Record<'name' | 'facility' | 'email' | 'device' | 'urgency' | 'question', string>;
export type OwnTicketErrors = Partial<Record<'name' | 'facility' | 'email' | 'question', string>>;

export interface OwnTicketRow {
  token: string;
  status: 'new';
  requester_name: string;
  facility: string | null;
  requester_email: string | null;
  device: (typeof devices)[number];
  urgency: (typeof urgencies)[number];
  question: string;
  /** Set now, so the Gmail bridge doesn't email the owner about a ticket they made themselves. */
  owner_notified_at: string;
}

export function blankOwnTicket(): OwnTicketInput {
  return { name: '', facility: '', email: '', device: 'not_sure', urgency: 'whenever', question: '' };
}

/** Checks the form in plain words. When it is fine, `row` is ready to insert into the tickets table. */
export function validateOwnTicket(input: OwnTicketInput, now: Date = new Date(), token: string = makeToken()): { errors: OwnTicketErrors; row: OwnTicketRow | null } {
  const errors: OwnTicketErrors = {};
  const name = input.name.trim();
  const facility = input.facility.trim();
  const email = input.email.trim();
  const question = input.question.trim();

  const nameLength = lengthBetween(name, 1, 80);
  if (nameLength === 'short') errors.name = 'Please write who asked. It can be your own name.';
  else if (nameLength === 'long') errors.name = 'Please keep the name under 80 letters.';
  if (facility.length > 120) errors.facility = 'Please keep the facility under 120 letters.';
  if (email && (!isValidEmail(email) || email.length > 200)) errors.email = "That email doesn't look right. Please check it, or leave it empty.";
  const questionLength = lengthBetween(question, 5, 2000);
  if (questionLength === 'short') errors.question = 'Please write the question. It needs at least 5 letters.';
  else if (questionLength === 'long') errors.question = 'Please keep the question under 2000 letters.';

  if (Object.keys(errors).length) return { errors, row: null };
  return {
    errors,
    row: {
      token,
      status: 'new',
      requester_name: name,
      facility: facility || null,
      requester_email: email || null,
      device: (devices as readonly string[]).includes(input.device) ? (input.device as OwnTicketRow['device']) : 'not_sure',
      urgency: (urgencies as readonly string[]).includes(input.urgency) ? (input.urgency as OwnTicketRow['urgency']) : 'whenever',
      question,
      owner_notified_at: now.toISOString(),
    },
  };
}
