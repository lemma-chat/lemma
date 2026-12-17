# Сборки Lemma для TestFlight и Google Play

[Карточка Google Play и чеклист выпуска Android](lemma-google.md)

Компиляция идёт в GitHub Actions (`.github/workflows/mobile-release.yml`), а
подпись и загрузка — на Mac владельца. Ключей для сторов в GitHub нет.

Почему так: локальная компиляция iOS загружает ноутбук настолько, что ломается
звук macOS, а держать ключ App Store Connect, сертификат Apple Distribution и
upload-keystore Android в облаке владелец не хочет.

## Одна команда

```sh
apps/mobile/scripts/store-release.sh ios
GOOGLE_PLAY_TRACK=alpha apps/mobile/scripts/store-release.sh android
```

Для публикации скрипт берёт последний коммит `main` с GitHub и проверяет успешный
CI этой ревизии. Он выбирает артефакт по коммиту, платформе и номеру сборки.
Если за время сборки ветка изменилась, скрипт остановится до подписи.
Выбирайте платформу и трек только для согласованного выпуска.

1. Скрипт спрашивает у стора следующий номер сборки (`fastlane <platform> next_build`) — ключом с этого Mac.
2. Запускает в GitHub Actions сборку без ключей и ждёт её (iOS — `macos-26`, Android — `ubuntu-latest`, 15–30 минут; Mac в это время не нагружен).
   - iOS: Xcode собирает архив без подписи. Затем `codesign` ставит временную подпись с правами App Group и push из файлов Expo.
   - Android: `.aab` с отладочной подписью.
3. Скачивает результат в `apps/mobile/build/ci/<run>/` и запускает
   - `fastlane ios publish` — экспорт архива с сертификатом Apple Distribution из связки ключей и ключом App Store Connect, проверка прав расширения уведомлений, загрузка в TestFlight;
   - `fastlane android publish` — подпись upload-ключом из `~/.gradle/gradle.properties`, сохранение `apps/mobile/build/android/lemma-<versionCode>-signed.aab` и загрузка в Google Play. По умолчанию используется `internal`, другой трек задаётся через `GOOGLE_PLAY_TRACK`.

Подпись и загрузка занимают одну-две минуты.

## Отдельная сборка для скачивания с сайта

```sh
apps/mobile/scripts/store-release.sh android-apk main
```

Запускайте после успешного CI на `main`. Скрипт выделяет новый versionCode,
собирает AAB в GitHub Actions без разделения по процессору, плотности экрана
и языку, подписывает на Mac и загружает в Google Play как черновик `internal`.
Закрытый тест `alpha` остаётся на своей версии. Для обычных выпусков используйте
режим `android` с разделением ресурсов.

Для сайта нужен подписанный Google Play APK без проверки источника установки.
В [generatedApks.list](https://developers.google.com/android-publisher/api-ref/rest/v3/generatedapks/list)
ищите `unprotectedGeneratedSplitApks` для модуля `base` без `splitId`.
У выбранного варианта не должно быть обязательных частей. Обычный
`generatedUniversalApk` при включённой защите может отправить пользователя
в магазин. Не меняйте защиту приложения целиком и не переподписывайте APK
ключом загрузки. Перед публикацией проверьте сертификат, новую установку без
аккаунта Google и обновление поверх предыдущей сборки Google Play.

### Публикация APK на lemma.chat

На Mac добавьте в `PATH` инструменты Android SDK Build Tools (`apksigner` и
`aapt`). После обработки сборки в Google Play укажите её versionCode.

```sh
cd apps/mobile
bundle exec ruby scripts/download-site-apk.rb 13
```

Скрипт проверяет подпись, пакет и версию и сохраняет APK в `build/android`.
Для обновления поверх версии из магазина нужен тот же сертификат Google Play.
Если меняется ключ подписи или минимальная версия Android, проверьте
совместимость и обновите условия выбора APK в скрипте.

После проверки на устройстве перенесите строку с SHA-256 и именем файла
в `design/prototypes/lemma/beta/android.sha256`. В соседнем `index.html`
обновите ссылку, атрибут `download`, версию, размер и SHA-256. Каждый выпуск
получает новое имя файла.

Из корня проекта выполните `apps/mobile/scripts/stage-site-apk.sh`. Скрипт
передаёт проверенный APK в закрытый каталог `/var/lib/lemma-artifacts/android`
вне веб-корня. В Git добавьте только страницу и манифест. После слияния PR
GitHub Actions проверяет SHA-256 и публикует сначала файл, затем страницу.
Сверьте SHA-256 скачанного с сайта APK с манифестом. Прежние ссылки
продолжают работать.

## Что лежит в GitHub — окружение `store`

| Имя | Вид | Зачем |
|---|---|---|
| `APPLE_TEAM_ID` | переменная | команда в проекте Xcode |
| `COMA_PUSH_RELAY_URL` | переменная | адрес push-relay в сборке |
| `GOOGLE_SERVICES_JSON` | секрет | клиентская конфигурация Firebase; она всё равно лежит внутри каждого APK, это не ключ подписи |

## Что лежит только на Mac владельца

Ключ App Store Connect (`.p8`), сертификат Apple Distribution в связке ключей,
сервисный аккаунт Google Play, upload-keystore Android и его пароли. Пути — в
`apps/mobile/.env` и `~/.gradle/gradle.properties`.

## Полностью локальная сборка

По-прежнему работает (`bundle exec fastlane ios beta` / `android beta`), но
грузит Mac и ломает звук — только если GitHub недоступен.
Локальная Android-сборка сохраняет копию в `apps/mobile/build/android/lemma-<versionCode>.aab`.

Имя Lemma в лаунчере Android генерируется из `name` в `apps/mobile/app.config.ts`.
Название карточки задаётся в Play Console для существующего приложения
`com.comamessenger.app`. Загрузка AAB через fastlane пропускает метаданные карточки.

## Android: APK для прямой раздачи

Подписанный Release APK собирается локально тем же upload-keystore
(`~/.coma/coma-upload.jks`, пароли — `COMA_UPLOAD_*` в
`~/.gradle/gradle.properties`, подписывает плагин `withAndroidReleaseSigning`):

```sh
cd apps/mobile
GOOGLE_SERVICES_FILE=… COMA_PUSH_RELAY_URL=https://push.coma-chat.com \
  COMA_BUILD_NUMBER=<versionCode> CI=1 npx expo prebuild --platform android --clean
cd android && ./gradlew assembleRelease \
  -PreactNativeArchitectures=armeabi-v7a,arm64-v8a --max-workers=2
# app/build/outputs/apk/release/app-release.apk
~/Library/Android/sdk/build-tools/<версия>/apksigner verify --print-certs app/build/outputs/apk/release/app-release.apk
```

- `versionCode` для следующей сборки берите в `bundle exec fastlane android next_build`.
  Для обновления установленного APK нужны больший `versionCode` и тот же сертификат подписи.
- Google Play переподписывает приложение своим ключом (Play App Signing). Приложение из
  Play и APK, подписанный upload-ключом, друг друга **не обновляют**: чтобы перейти,
  нужно удалить приложение (вместе с данными входа). Если APK раздаётся рядом с Play,
  берите подписанный Google universal APK: Play Console → «Обзор App Bundle» →
  нужная версия → «Скачать» → «Подписанный универсальный APK».
- Без `GOOGLE_SERVICES_FILE` сборка проходит, но push на Android не работает.
- Устанавливают APK «из неизвестных источников»; Android 15+ спросит разрешение для
  браузера или файлового менеджера, из которого открыт файл.

## Google Play: закрытое тестирование и выход в продакшен

Аккаунт разработчика — личный. Для личных аккаунтов, созданных после 13 ноября 2023 года,
Google открывает продакшен только после закрытого теста: **не меньше 12 тестировщиков,
подписанных на тест 14 дней подряд**, затем заявка на доступ к продакшену с ответами
о тесте. Внутреннее тестирование (`internal`, куда грузит `fastlane android beta`)
в эти 14 дней не засчитывается. [Требования Google Play](https://support.google.com/googleplay/android-developer/answer/14151465?hl=ru)

1. Play Console → «Тестирование» → «Закрытое тестирование» → трек `alpha` → списки
   тестировщиков (адреса Google-аккаунтов или Google Group). Набирайте 15–20 человек:
   кто отпишется, тот выпадет из счёта.
2. Загрузка в закрытый трек: `GOOGLE_PLAY_TRACK=alpha apps/mobile/scripts/store-release.sh android`
   из актуальной `main` после успешного CI. Первую сборку на
   новый трек проверяет Google — от нескольких часов до нескольких дней.
3. Тестировщики принимают приглашение по ссылке «Присоединиться в Google Play» и
   ставят приложение из Play. Счёт 14 дней идёт, пока 12+ человек остаются в тесте;
   выпускайте обновления в этот период — Google смотрит на активность теста.
4. До отправки на проверку заполните: политика конфиденциальности (URL), «Безопасность
   данных», возрастной рейтинг, целевая аудитория, категория, контакты, «Доступ к
   приложению»: вход требует адрес сервера и учётную запись — дайте проверяющим
   демо-сервер (например `coma-chat.com`) и логин/пароль тестового пользователя.
5. Через 14 дней: «Панель управления» → «Подать заявку на доступ к продакшену».
   Ответ — до 7 дней. После одобрения — продакшен-трек и обычная проверка релиза.
