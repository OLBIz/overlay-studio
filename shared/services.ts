export const serviceKeys = ["yandex", "apple", "youtube"] as const;
export type Service = (typeof serviceKeys)[number];
export const services = {
  yandex: {
    name: "Yandex Music",
    url: "https://music.yandex.ru/",
    match: /(?:yandex|яндекс)[\s._-]*(?:music|музыка)/i,
  },
  apple: {
    name: "Apple Music",
    url: "https://music.apple.com/",
    match: /apple[\s._-]*music|itunes/i,
  },
  youtube: {
    name: "YouTube Music",
    url: "https://music.youtube.com/",
    match: /youtube[\s._-]*music|ytmdesktop/i,
  },
};
export const automatic = "@windows:current";
export const serviceSource = (key: Service) => "@service:" + key;
export function boundService(source: string) {
  return serviceKeys.find((key) => source === serviceSource(key));
}
export type Bindings = Partial<Record<Service, string>>;
export function resolvePlayer(player: string, links: Bindings) {
  const service = boundService(player);
  return service ? (links[service] ?? "") : player;
}
export function identifyPlayer(id: string) {
  return serviceKeys.find((key) => services[key].match.test(id));
}
export function canBind(service: Service, id: string) {
  const key = identifyPlayer(id);
  return !key || key === service;
}
export const isSpotifyApp = (id: string) => /spotify/i.test(id);
export function playerName(id: string) {
  const key = identifyPlayer(id);
  if (key) return services[key].name;
  if (isSpotifyApp(id)) return "Spotify";
  const browsers: [RegExp, string][] = [
    [/msedge|microsoftedge/i, "Microsoft Edge"],
    [/yandexbrowser|yandex.browser/i, "Yandex Browser"],
    [/chrome/i, "Google Chrome"],
    [/firefox/i, "Firefox"],
    [/opera/i, "Opera"],
    [/brave/i, "Brave"],
    [/videolan|^vlc/i, "VLC"],
    [/zunemusic/i, "Media Player"],
  ];
  return (
    browsers.find(([pattern]) => pattern.test(id))?.[1] ??
    id
      .split("\\")
      .pop()!
      .replace(/\.exe$/i, "")
  );
}
export function sourceName(source: string) {
  const key = boundService(source);
  if (key) return services[key].name;
  if (source === automatic) return "Automatic detection";
  return source ? playerName(source) : "Demo music";
}
