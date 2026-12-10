import { buildServices } from '../container';

describe('buildServices', () => {
  it('requires the API key in production', () => {
    expect(buildServices({ NODE_ENV: 'production' }).apiKeyRequired).toBe(true);
  });

  it('does not require the API key outside production', () => {
    expect(buildServices({ NODE_ENV: 'development' }).apiKeyRequired).toBe(false);
    expect(buildServices({}).apiKeyRequired).toBe(false);
  });

  it('reads API_KEY', () => {
    expect(buildServices({ API_KEY: 'k' }).apiKey).toBe('k');
  });

  it('treats an empty API_KEY as not set', () => {
    expect(buildServices({ API_KEY: '' })).not.toHaveProperty('apiKey');
  });

  it('reads an optional BASE_URL', () => {
    expect(buildServices({ BASE_URL: 'https://sho.rt' }).baseUrl).toBe('https://sho.rt');
    expect(buildServices({})).not.toHaveProperty('baseUrl');
  });
});
