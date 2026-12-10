import { parseDevice } from '../../utils/parseDevice';

const UA = {
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  android:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
  macChrome:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
  windowsEdge:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 Edg/120.0',
  googlebot: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  bingbot: 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
  twitterbot: 'Twitterbot/1.0',
  slackbot: 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
  facebook: 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  curl: 'curl/8.4.0',
  python: 'python-requests/2.31.0',
  headless: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/120.0 Safari/537.36',
};

describe('parseDevice', () => {
  it.each([
    ['iPhone Safari', UA.iphone, 'mobile'],
    ['Android Chrome', UA.android, 'mobile'],
    ['iPad Safari', UA.ipad, 'tablet'],
    ['macOS Chrome', UA.macChrome, 'desktop'],
    ['Windows Edge', UA.windowsEdge, 'desktop'],
    ['Googlebot', UA.googlebot, 'bot'],
    ['Bingbot', UA.bingbot, 'bot'],
    ['Twitterbot', UA.twitterbot, 'bot'],
    ['Slackbot', UA.slackbot, 'bot'],
    ['Facebook crawler', UA.facebook, 'bot'],
    ['curl', UA.curl, 'bot'],
    ['python-requests', UA.python, 'bot'],
    ['headless Chrome', UA.headless, 'bot'],
  ])('classifies %s as %s', (_label, ua, expected) => {
    expect(parseDevice(ua)).toBe(expected);
  });

  it.each(['', '   '])('treats an empty User-Agent %p as a bot', (ua) => {
    expect(parseDevice(ua)).toBe('bot');
  });

  it('treats an unrecognised non-bot string as desktop', () => {
    expect(parseDevice('SomeCustomApp/1.0')).toBe('desktop');
  });

  it('does not flag words that merely contain "bot" mid-word', () => {
    expect(parseDevice('Mozilla/5.0 (Macintosh) Robotics-Browser/1.0')).toBe('desktop');
  });
});
