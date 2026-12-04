import { fireEvent, render, screen } from '@testing-library/react';
import AppInstallButtons from '../../src/components/AppInstallButtons';
import { detectPlatform } from '../../src/lib/appPlatform';

const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPAD_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

function renderWithAgent(userAgent: string) {
  jest.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  render(<AppInstallButtons />);
  return Array.from(document.querySelectorAll('.lp-app-row > *')).map((el) => el.textContent);
}

afterEach(() => jest.restoreAllMocks());

test('detects Android, iPhone, iPad (Mac user agent with touch) and desktop', () => {
  expect(detectPlatform(ANDROID_UA)).toBe('android');
  expect(detectPlatform(IPHONE_UA)).toBe('ios');
  expect(detectPlatform(IPAD_UA, 5)).toBe('ios');
  expect(detectPlatform(IPAD_UA, 0)).toBe('desktop');
  expect(detectPlatform(DESKTOP_UA)).toBe('desktop');
});

test('the visitor\'s own phone comes first; desktop shows both, Android first', () => {
  expect(renderWithAgent(ANDROID_UA)).toEqual(['Download Android App', 'Install on iPhone']);
  document.body.innerHTML = '';
  expect(renderWithAgent(IPHONE_UA)).toEqual(['Install on iPhone', 'Download Android App']);
  document.body.innerHTML = '';
  expect(renderWithAgent(DESKTOP_UA)).toEqual(['Download Android App', 'Install on iPhone']);
});

test('the Android button downloads the APK', () => {
  renderWithAgent(DESKTOP_UA);
  const link = screen.getByText('Download Android App').closest('a') as HTMLAnchorElement;
  expect(link.getAttribute('href')).toBe('/downloads/skilldara.apk');
  expect(link.hasAttribute('download')).toBe(true);
});

test('the iPhone button opens the Add to Home Screen steps, and Escape closes them', () => {
  renderWithAgent(IPHONE_UA);
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByText('Install on iPhone'));
  expect(screen.getByRole('dialog')).toHaveTextContent('Open skilldara.com in Safari, tap Share, then tap Add to Home Screen.');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
});
