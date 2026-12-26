# Overlay Studio · Overlay Developer Guide

Creator Update 2.0 • OWIDGET 1 • SDK 1.0

## Part I — Manual Development

Overlay Studio запускает локальные веб-приложения в прозрачном Browser Source. Автор выбирает дизайн, логику, инструменты и структуру файлов. Пакеты хранятся на компьютере. Для обмена достаточно одного файла .owidget.

### Первый проект

В Creator Studio выберите «Новый проект». Откройте manifest.json, задайте постоянный уникальный id, имя и версию. Минимальный пакет состоит из двух файлов.

```json
{
  "manifestVersion": 1,
  "id": "studio.alex-clock",
  "name": "Local Clock",
  "version": "1.0.0",
  "entry": "clock.html",
  "permissions": []
}
```

Создайте clock.html и вставьте код. Такому виджету данные Overlay Studio не требуются.

```html
<!doctype html>
<meta charset="utf-8">
<style>time { font: bold 64px system-ui; color: white }</style>
<time></time>
<script>
  function draw() {
    document.querySelector("time").textContent = new Date().toLocaleTimeString();
  }
  draw();
  setInterval(draw, 1000);
</script>
```

Нажмите Ctrl+S. Проверьте часы на шахматной подложке. Нажмите «Установить», прочитайте список прав. Откройте в библиотеке «Сообщество», добавьте экземпляр и скопируйте URL. В OBS создайте источник «Браузер», вставьте ссылку, задайте ширину и высоту холста и оставьте приложение открытым. У каждого экземпляра свой URL. Сохраните порт сервера при переносе сцен. Настройки и дубликаты доступны через «Мои виджеты».

### Проекты и файлы

Папка импорта или корень архива должны содержать manifest.json. Относительные пути в нём отсчитываются от корня. В HTML и CSS пути разрешаются относительно документа или таблицы стилей. Например, dist/start.html может подключать ./styles/theme.css и ../images/logo.png. Во встроенном редакторе используйте кнопку перемещения и введите новый относительный путь файла. При перемещении исправьте ссылки. Виртуальная пустая папка представлена файлом .keep. Путь к ресурсу можно скопировать в дереве файлов. Кнопка папки добавляет её содержимое. Можно перетащить файлы на проект, а архив на библиотеку.

Для React, Vue, Svelte или TypeScript соберите статический браузерный проект во внешнем окружении. Для Vite задайте base: "./". Сохраните локальные чанки JS, CSS и ресурсы, добавьте manifest.json рядом с каталогом dist и укажите entry "dist/index.html". Поддерживаются модули браузера. Избегайте абсолютных путей, CDN, установки зависимостей при запуске, рабочих потоков и серверного рендеринга. Возможности Canvas, SVG, Web Animations, WebGL и декодирования зависят от браузера и GPU.

### Настройки и события

Чтобы добавить нативные настройки, запишите в manifest поле "editor": {"mode":"native","schema":"controls.json"}. Создайте controls.json.

```json
{
 "schemaVersion": 1,
 "groups": [{"id":"style","label":"Вид","fields":[
   {"id":"accent","type":"color","label":"Цвет","default":"#c4b5fd"},
   {"id":"show","type":"toggle","label":"Показывать","default":true},
   {"id":"size","type":"slider","label":"Размер","min":12,"max":96,"step":1,"default":48,"unit":"px","visibleWhen":{"field":"show","equals":true}},
   {"id":"logo","type":"image","label":"Логотип"},
   {"id":"wave","type":"button","label":"Махнуть"}
 ]}]
}
```

Добавьте в конец HTML следующий скрипт. В обработчиках событий используйте textContent для внешних строк.

```js
Overlay.onReady(async () => {
  const clock = document.querySelector("time");
  function paint(s) {
    clock.hidden = !s.show;
    clock.style.color = s.accent;
    clock.style.fontSize = s.size + "px";
  }
  paint(await Overlay.settings.getCurrent());
  const stop = Overlay.settings.onChange(paint);
  Overlay.settings.onAction(id => {
    if (id === "wave") clock.animate([{opacity:0},{opacity:1}], 300);
  });
  addEventListener("pagehide", stop, {once:true});
});
```

Для музыки запросите music.read. Пользователь сам решает, разрешать ли доступ. Пример для HTML с элементом <strong>.

```js
Overlay.onReady(async () => {
  if (!Overlay.runtime.permissions.includes("music.read")) return;
  const title = document.querySelector("strong");
  const paint = t => title.textContent = t ? t.artist + " — " + t.title : "…";
  paint(await Overlay.music.getCurrent());
  Overlay.music.onChange(paint);
});
```

Для чата запросите chat.read и подпишитесь на Overlay.chat.onMessage(m => console.log(m.text)). Для событий используйте events.read и Overlay.events.onEvent(e => console.log(e.type, e.username)). Обрабатывайте удаление сообщений и отключение провайдера. Сервис подключает владелец приложения в «Подключениях». Токены в виджете не нужны.

### Собственные панели

Режим custom использует отдельный HTML. Пример поля manifest — "editor":{"mode":"custom","entry":"tools/panel.html"}. Без схемы значения задаёт панель в пределах типов Settings. Со схемой возможны только объявленные ключи. Для гибридного режима задайте "editor":{"mode":"hybrid","schema":"controls.json","entry":"tools/panel.html"}. Появятся нативные разделы и отдельная панель. В любую группу можно вставить поле {"id":"dial","label":"Регулятор","type":"custom","entry":"tools/dial.html","height":180}. Оно подключается к той же модели. У каждого редактора собственный изолированный документ. Точка входа рендера должна отличаться от редакторских страниц.

Пример tools/panel.html для обоих вариантов с ключом size. Панель автора может принять палитру после загрузки и при переключении темы. Родитель отправляет только редактору сообщение с type "overlay.palette", theme "light" или "dark" и объектом colors. Ключи — canvas, surface, elevated, accent, on-accent, text, text-secondary, border, success, error. Виджет и OBS таких сообщений не получают. Применение цветов необязательно.

```html
<style>
:root { --ink:#f2f1ee; --panel:#1c1d20; --accent:#b9c9ff }
body { color:var(--ink); background:var(--panel); font:14px system-ui }
input { accent-color:var(--accent) }
</style>
<label>Размер <input type="range" min="12" max="96"></label>
<script>
window.addEventListener("message", e => {
  if (e.source !== parent || e.data?.type !== "overlay.palette") return;
  const style = document.documentElement.style;
  style.setProperty("--ink", e.data.colors.text);
  style.setProperty("--panel", e.data.colors.surface);
  style.setProperty("--accent", e.data.colors.accent);
});
Overlay.onReady(async () => {
  const input = document.querySelector("input");
  function sync(s) { input.value = s.size ?? 48 }
  sync(await Overlay.settings.getCurrent());
  Overlay.settings.onChange(sync);
  input.onchange = () => Overlay.settings.set({size:+input.value}).catch(console.error);
});
</script>
```

### Ресурсы, конфигурации и обновления

Добавляйте изображения, шрифты, модели, видео и звуки в проект. Для обычного HTML достаточно относительного src. Для выбранного файла используйте img.src = Overlay.assets.url(s.logo) при каждом обновлении настроек. Ссылки действуют только в текущем сеансе. Для длительного хранения состояния запросите storage и используйте await Overlay.storage.set("visits", 1). Для предпочтений используйте настройки. Пресеты пользователя хранят параметры экземпляра. Выбор включения пользовательских файлов доступен при экспорте .oconfig. Обычный .owidget содержит файлы проекта, включая всё добавленное автором в дерево. Проверяйте состав перед передачей. Исключайте .env, пароли и локальные файлы авторизации.

Кнопка .owidget собирает проверенный проект. Кнопка ZIP сохраняет исходники, включая черновики с ошибками. Передайте .owidget получателю. Он может импортировать его без исходной папки. Для обновления сохраните id, измените version, импортируйте и подтвердите замену. Равные и более старые совместимые версии тоже можно установить явно. Каждая замена требует выбора прав. Настройки и пресеты переносятся по ключам. Несовместимые значения получают новые значения по умолчанию. Оставляйте стабильными id полей. Конфигурацию и предыдущий пакет можно заранее экспортировать.

### Отладка

Ctrl+F открывает поиск и замену. В панели исходников можно форматировать HTML, CSS, JS, TS и JSON. Автосохранение записывает черновик примерно через 700 мс. Сохранение обновляет предпросмотр проекта. Обычная смена параметров передаётся по SDK. Размер холста определяет область в CSS-пикселях, масштаб увеличивает содержимое относительно вписанного холста. При увеличении возможна обрезка. В OBS используйте указанные редактором размеры.

Проверяйте консоль, режим без прав, тестовые события, работу при отключении сервисов, два экземпляра и перезапуск. При пустом экране проверьте entry, регистр путей, цвета текста, доступ к сервису, разрешения, подключение сервера и состояние экземпляра. Проверьте, что точки входа используют локальные файлы и валидный UTF-8. Если не работает видео, проверьте кодек в OBS и Electron отдельно. Ошибку манифеста можно исправить прямо в черновике. Тестовые события видит только тестовый предпросмотр с соответствующим разрешением в манифесте. Переход на реальные данные требует выбора прав.

## Part II — AI-Assisted Development

Этот файл можно целиком передать внешнему помощнику. Части I и III содержат исполняемые примеры и контракт. Для типизации приложите overlay.d.ts. Для автоматической проверки структуры приложите manifest.schema.json и settings.schema.json из Developer Center.

Overlay Studio — локальный хост HTML-проектов для OBS. Уточните у автора концепцию, источники данных, реакции и способы управления. Дизайн, структура, библиотеки, анимации и сложность определяются задачей. Подготовьте готовую к запуску статическую веб-сборку с локальными относительными ресурсами. Браузер должен открыть entry без установки зависимостей. Для автономного проекта достаточно manifest.json и HTML. Архив ZIP с manifest.json в корне получает расширение .owidget. Включите все файлы, на которые ссылается проект.

Если нужны данные, запросите минимальные права из Part III. Глобальный Overlay загружается до скриптов страницы. Дождитесь onReady, проверьте runtime.permissions, прочитайте getCurrent, подпишитесь на изменения. Поддержите null, паузу, потерю связи, удаление сообщений и повторную загрузку. Отрисовывайте текст как текст. Освобождайте ресурсы и подписки. Для плавной анимации используйте requestAnimationFrame и локальную интерполяцию между обновлениями. Для интерактивного управления создайте отдельный документ редактора. Связь между ним и показом идёт через settings, editor.action и параметры выбранных файлов. Гибридный пример из Part I применим к произвольной визуальной задаче.

Перед передачей проверьте JSON, дерево, совместимость SDK 1.0 и относительные пути. Откройте папку в Creator Studio, проверьте предпросмотр, симулятор и журнал. Протестируйте узкий и широкий холсты, нативные и пользовательские элементы, отказ в разрешениях и перенос архива. Проверьте обновление поверх прошлого id, если это новая версия. Зафиксируйте требования к GPU, кодекам и подключённым сервисам. Документируйте только фактически задействованные функции.

## Part III — Technical Reference

### Package v1

ZIP Store или Deflate, расширение .owidget или .zip. До 512 записей, до 32 MiB на архив и файл, до 64 MiB суммарно после распаковки. HTML-вход до 4 MiB, манифест и схема до 512 KiB каждый, обложка до 2 MiB. Пути Unicode NFC, до 200 символов, до 12 сегментов. Разрешены буквы, цифры, пробелы, _, @, дефис и точка. Используйте / между сегментами. Зарезервированы @sdk.js и @instance/. Файлы .env, .npmrc, obs.bin, spotify.bin, twitch.bin, сертификаты PEM/PFX/P12 и каталог .git исключены из пакетов. Исключены обход каталогов, служебные имена Windows, ссылки, шифрование, повторные пути с разным регистром. Содержимое проходит проверку CRC. Пакеты и конфигурации хранятся отдельно от studio.json. Лимит библиотеки — 100 пакетов и 100 экземпляров.

Обязательные поля manifest.json — manifestVersion (число 1), id (ключ), name (1–120 символов), version (три целых числа через точку), entry (относительный .html или .htm), permissions (массив уникальных разрешений). Допустимы sdkVersion "1.0", author, description до 800 символов, preview (PNG, JPEG, WebP, GIF, AVIF), dimensions {width,height} от 16×16 до 7680×4320, editor. Холст по умолчанию 640×360. Масштаб 0.1–4, opacity 0–1. editor.mode native требует schema, custom требует entry и допускает schema, hybrid требует обе ссылки. Неизвестные свойства и несовместимые версии отклоняются. Точная машинная форма доступна в manifest.schema.json.

### Settings schema v1

settings.schema.json описывает {schemaVersion:1,groups:[{id,label,visibleWhen?,fields:[]}]}. До 40 групп, 100 полей в группе и 256 полей суммарно. Порядок соответствует массивам. Ключи начинаются с латинской буквы, далее допускаются латинские буквы, цифры, точки, дефисы и _ до общей длины 80. Исключены constructor, prototype и __proto__. Поле требует id, label и type. Дополнительно допустимы default, description, hint, visibleWhen, enabledWhen. Условия {field,equals} сравнивают одно значение, включая массивы с учётом порядка. Скрытые параметры сохраняются. Регистр полей, ссылки на зависимости, допустимость default и пресетов дополнительно проверяет приложение.

* slider, number — числа min…max с шагом step от min. По умолчанию 0…100 и шаг 1. unit задаёт подпись.
* toggle — boolean. color — #RRGGBB. gradient — массив двух цветов.
* select и multiselect требуют options со строками. Результат — строка или массив уникальных вариантов. font принимает строку и необязательные options.
* text, textarea — строки, maxLength до 8192. keybind записывает комбинацию клавиш, обработку определяет автор.
* image, audio, video — строка пути пакета или ссылка @instance/ключ. Значение по умолчанию может быть пустым.
* preset — presets вида {"Warm":{"accent":"#ff9933"}}. Выбор применяет набор параметров и сохраняет имя варианта в поле.
* button вызывает settings.onAction с id. separator выводит заголовок. custom в гибридной группе требует отдельный entry и допускает height 60…1400. Эти три типа не создают собственных значений.

Settings — словарь до 256 ключей с числами, boolean, строками до 8192 знаков или массивами до 64 строк по 256 знаков. Общая длина JSON до 65536 символов. Изменения проходят повторную проверку в доверенном процессе. При отклонении Promise завершается ошибкой.

### SDK API 1.0

Полный набор сигнатур и структур приведён ниже. Все on… возвращают функцию отписки. Topic.getCurrent() возвращает Promise текущего снимка. Для событий возвращается последнее событие с момента подключения или null. Topic.onChange(fn) передаёт новые значения. Значения времени в миллисекундах, timestamp от эпохи Unix. Отсутствие источника обозначается null. При отказе в праве чтение возвращает отклонённый Promise, события источника не отправляются.

* music.read — music, данные локального источника Now Playing. Обложка data URL или пустая строка. Приватный Spotify и персональный Web API исключены. Во встроенном демо возможен provider demo.
* chat.read — chat, события Twitch. onDelete передаёт id сообщения, onRemoveUser — userId, onClear очищает весь поток. Фрагменты могут включать id эмоции, бейджи — id изображения. Сетевые URL Twitch из песочницы недоступны.
* events.read — events, события поддержки Twitch, доступные подключённому аккаунту. Donation доступен в симуляторе. onStatus сообщает о связи с провайдером.
* timer.read — timer, выбранный активный Countdown или первый включённый в режиме Auto. remainingMs равен null для секундомера.
* stream.read — stream, Twitch Helix с общим кэшем до 30 секунд. live:false означает офлайн, null означает отсутствие данных.
* obs.read — obs, имя текущей Program-сцены при активном подключении OBS WebSocket. API доступен для чтения.
* storage — хранилище JSON экземпляра, до 65536 байт. get для отсутствующего ключа возвращает null. Черновики используют память.
* runtime — режим preview, obs или editor, идентификатор экземпляра, версия, соединение и разрешения. settings и assets доступны без дополнительных прав. assets.url принимает путь от корня пакета или ссылку на выбранный ресурс. Пользовательские файлы хранятся отдельно, до 32 MiB на экземпляр.
* Только editor может отправлять settings.set(patch), settings.reset(), editor.action(id), editor.pickAsset(id). Выбор файла требует подтверждения пользователя и связанного поля image, audio или video. Promise pickAsset сообщает о передаче запроса. Итог приходит в settings.onChange. Редактор получает настройки и ресурсы, данные провайдеров доступны рендереру.

### Runtime и ограничения

Код выполняется в sandbox allow-scripts с непрозрачным origin и отдельным каналом WebSocket. Доступны файлы своей сессии, локальные сценарии, встроенные стили и данные изображений. Закрыты Node, IPC, внешние запросы, формы, окна, вложенные фреймы, eval и произвольная навигация за пределы хоста. Пакет остаётся сторонним кодом. Валидация структуры не оценивает его поведение. Разрешения общие для экземпляров пакета. Для отзыва используйте библиотеку. При смене прав и кода документы загружаются заново. OBS переподключается после перезапуска сервера.

До 90 входящих сообщений за секундный интервал на экземпляр и режим, размер сообщения до 96 KiB, до 32 ожидающих запросов, тайм-аут 10 секунд. Консоль хранит 200 записей, до 30 за интервал, по 1200 знаков. Используйте ограничение частоты при перетаскивании. Тайм-аут heartbeat составляет 15 секунд для видимого документа и 90 секунд для скрытого. При тайм-ауте хост закрывает соединение и снимает виджет с показа. Процессорное время и GPU зависят от браузера. Ошибки Editor only, Storage denied, Storage quota exceeded, Permission denied, Invalid setting, SDK timeout и Disconnected следует обрабатывать через catch. При зависании перезапустите предпросмотр или обновите источник.

Ресурсы с MIME-типами PNG, JPEG, WebP, GIF, SVG, AVIF, MP4, WebM, MP3, WAV, OGG, WOFF, WOFF2, TTF, OTF, GLB, GLTF, OBJ и BIN обслуживаются локально. Поддержка конкретных кодеков зависит от сборки Chromium. Для шрифтов используйте @font-face. Для локальных моделей используйте fetch(Overlay.assets.url("models/scene.glb")). Неподдерживаемые типы выдаются как application/octet-stream.

### Примеры

В Developer Center есть пять проектов. Custom Clock показывает системные часы и нативные параметры. Retro Cassette демонстрирует вложенный HTML, модуль JS и SVG. Stream Pet реагирует на чат и события, принимает картинку пользователя и команду Wave. Animation Playground связывает редактор кривой с нативными полями. Custom Countdown использует состояние таймера и пресеты. Нажмите карточку для редактирования копии, проверьте симулятор и экспортируйте .owidget.

## TypeScript · overlay.d.ts

```ts
/** Overlay SDK 1.0. Global in sandboxed .owidget documents. */
declare namespace OverlaySDK {
 type Off=()=>void;
 type Listener<T>=(callback:(value:T)=>void)=>Off;
 type Value=string|string[]|boolean|number;
 type Settings=Record<string,Value>;
 type Json=null|string|boolean|number|Json[]|{[key:string]:Json};
 type Permission="music.read"|"chat.read"|"events.read"|"stream.read"|"timer.read"|"obs.read"|"storage";
 type Connection="connected"|"loading"|"error"|"disconnected"|"unavailable";
 interface Track {provider:"windows"|"demo";title:string;artist:string;album:string;artworkUrl:string;durationMs:number;positionMs:number;isPlaying:boolean}
 interface Timer {mode:string;phase:"normal"|"attention"|"final"|"completion";status:"idle"|"running"|"paused"|"completed";durationMs:number;remainingMs:number|null;elapsedMs:number}
 interface Message {id:string;userId:string;channelId?:string;username:string;displayName:string;color?:string;text:string;timestamp:number;provider:string;roles:string[];badges:{set:string;version:string;image?:string}[];fragments?:{text:string;emote?:string}[];bits?:number;reply?:string}
 type ChatEvent={type:"message";message:Message}|{type:"remove";id:string}|{type:"removeUser";userId:string}|{type:"clear"};
 interface Activity {id:string;type:"subscriber"|"follower"|"gift"|"resub"|"raid"|"bits"|"donation";provider:string;timestamp:number;username:string;displayName?:string;months?:number;viewers?:number;count?:number;amount?:number;currency?:string;metadata?:Record<string,string|number|boolean>}
 type Stream={live:false}|{live:true;title:string;viewers:number;game:string;startedAt:string};
 interface Topic<T>{getCurrent():Promise<T>;onChange:Listener<T>}
 interface API {
 onReady(callback:()=>void):Off;
 runtime:{readonly sdkVersion:"1.0";readonly connected:boolean;readonly mode:"loading"|"preview"|"obs"|"editor";readonly instanceId:string;readonly permissions:Permission[];onConnection:Listener<boolean>};
 music:Topic<Track|null>;
 chat:Topic<ChatEvent|null>&{onMessage:Listener<Message>;onClear:Listener<void>;onDelete:Listener<string>;onRemoveUser:Listener<string>;onStatus:Listener<Connection>};
 events:Topic<Activity|null>&{onEvent:Listener<Activity>;onStatus:Listener<Connection>};
 stream:Topic<Stream|null>;
 obs:Topic<{connected:boolean;scene:string|null}|null>;
 timer:Topic<Timer|null>;
 settings:Topic<Settings>&{set(patch:Settings):Promise<Settings>;reset():Promise<Settings>;onAction:Listener<string>};
 storage:{get(key:string):Promise<Json>;set(key:string,value:Json):Promise<void>;remove(key:string):Promise<void>};
 editor:{action(id:string):Promise<void>;pickAsset(id:string):Promise<void>};
 assets:{url(path:string):string};
 }
}
declare const Overlay:OverlaySDK.API;
```
