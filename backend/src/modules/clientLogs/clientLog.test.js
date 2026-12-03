// Browser error reports and the error log format; no database needed
import { jest } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../app.js';
import logger from '../../utils/logger.js';

process.env.JWT_SECRET ||= 'client-log-test-secret';

let errorSpy;
beforeEach(() => {
  errorSpy = jest.spyOn(logger, 'error').mockImplementation(() => logger);
});
afterEach(() => errorSpy.mockRestore());

describe('POST /api/client-logs', () => {
  it('logs a browser error with page, source, stack and the logged-in user', async () => {
    const token = jwt.sign({ id: 'user123' }, process.env.JWT_SECRET);
    const res = await request(app)
      .post('/api/client-logs')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: 'XLSX is not defined', stack: 'ReferenceError: XLSX is not defined\n    at page.js:19', page: '/dashboard/vendors/v1/bulk-upload', source: 'bulk-upload:validate', context: { fileName: 'bills.xlsx' } });

    expect(res.status).toBe(204);
    expect(errorSpy).toHaveBeenCalledWith('[client] XLSX is not defined', expect.objectContaining({
      page: '/dashboard/vendors/v1/bulk-upload',
      source: 'bulk-upload:validate',
      userId: 'user123',
      context: { fileName: 'bills.xlsx' },
      stack: expect.stringContaining('XLSX is not defined')
    }));
  });

  it('accepts reports without login and caps huge fields', async () => {
    const res = await request(app).post('/api/client-logs').send({ message: 'x'.repeat(5000), stack: 's'.repeat(10000) });

    expect(res.status).toBe(204);
    const [message, meta] = errorSpy.mock.calls[0];
    expect(message.length).toBeLessThanOrEqual('[client] '.length + 500);
    expect(meta.userId).toBeNull();
    expect(meta.stack.length).toBe(4000);
  });
});

describe('error log format', () => {
  it('keeps extra details instead of dropping them', () => {
    // The file transports use the logger's own (uncoloured) format
    const out = logger.format.transform({ level: 'error', message: 'GET /api/x | boom', status: 500, userId: 'u1', stack: 'Error: boom\n    at a.js:1' }, {});
    const line = out[Symbol.for('message')];
    expect(line).toContain('GET /api/x | boom | {"status":500,"userId":"u1"}');
    expect(line).toContain('at a.js:1');
    expect(line).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} \[error\]/);
  });
});
