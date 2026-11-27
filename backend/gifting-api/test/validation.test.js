import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { validatePerson, validateQuestions, defaultQuestions } from '../src/index.js';

test('the legacy index.html link redirects inside the gifting app', async () => {
  for (const method of ['GET', 'HEAD']) {
    const response = await worker.fetch(new Request('https://qstodder.com/gifting/index.html', { method }), {});
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('Location'), 'https://qstodder.com/gifting/');
  }
});

test('full name is the only required answer', () => {
  assert.deepEqual(validatePerson({ name: '  Alex Tan  ', answers: {} }, defaultQuestions), { name: 'Alex Tan', answers: {} });
  assert.throws(() => validatePerson({ name: '   ', answers: {} }, defaultQuestions));
});
test('answers are constrained to the shared schema', () => {
  assert.throws(() => validatePerson({ name: 'Alex', answers: { categories: ['Unknown option'] } }, defaultQuestions));
  assert.throws(() => validatePerson({ name: 'Alex', answers: { interests: 'a'.repeat(2001) } }, defaultQuestions));
  assert.deepEqual(validatePerson({ name: 'Alex', answers: { 'sweet-salty': 'Salty', categories: ['Books'], unknown: 'ignored' } }, defaultQuestions).answers, { categories: ['Books'], 'sweet-salty': 'Salty' });
});
test('either/or requires exactly two distinct choices', () => {
  for (const options of [[], ['A'], ['A', 'A'], ['A', 'B', 'C']]) assert.throws(() => validateQuestions([{ id: 'test', label: 'Test', type: 'either', options }]));
  assert.equal(validateQuestions([{ id: 'test', label: ' Test ', type: 'either', options: ['A', 'B'] }])[0].label, 'Test');
});
test('duplicate question IDs and oversized schemas are rejected', () => {
  assert.throws(() => validateQuestions([defaultQuestions[0], defaultQuestions[0]]));
  assert.throws(() => validateQuestions(Array(41).fill(defaultQuestions[0])));
  assert.deepEqual(validateQuestions([]), []);
});
test('Other answers work alone or alongside listed choices and are bounded', () => {
  const body = { name: 'Alex', answers: { categories: ['Books'] }, otherAnswers: { categories: '  Pottery  ' } };
  assert.deepEqual(validatePerson(body, defaultQuestions).otherAnswers, { categories: 'Pottery' });
  assert.equal(validatePerson({ ...body, answers: {} }, defaultQuestions).otherAnswers.categories, 'Pottery');
  assert.deepEqual(validatePerson({ ...body, otherAnswers: {} }, defaultQuestions).otherAnswers, {});
  for (const value of ['a'.repeat(301), ['bad'], 5]) assert.throws(() => validatePerson({ ...body, otherAnswers: { categories: value } }, defaultQuestions));
});
