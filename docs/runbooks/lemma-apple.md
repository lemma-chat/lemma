# Lemma в Apple Developer, App Store Connect и TestFlight

## Идентификаторы

| Назначение                               | Значение в проекте                                                  |
| ---------------------------------------- | ------------------------------------------------------------------- |
| Имя приложения на устройстве             | `Lemma`                                                             |
| Bundle ID приложения и APNs topic        | `com.comamessenger.app`                                             |
| Bundle ID Notification Service Extension | `com.comamessenger.app.notification-service`                        |
| App Group приложения и расширения        | `group.com.comamessenger.app`                                       |
| Expo slug                                | `coma`                                                              |
| URL-схемы в iOS                          | `coma://`, `com.comamessenger.app://`, `exp+coma://` для dev client |
| Версия в Expo и источник номера сборки   | `1.0.1`, `COMA_BUILD_NUMBER` из release-процесса                    |
| Публичный домен бренда                   | `lemma.chat`                                                        |
| Действующий push relay для сборок        | `https://push.coma-chat.com`                                        |

Bundle ID, App Group и имя расширения берутся из
[Expo-конфига](../../apps/mobile/app.config.ts) и
[конфига расширения](../../apps/mobile/targets/notification-service/expo-target.config.js).
Team ID передаётся через `APPLE_TEAM_ID`. Числовой Apple ID приложения и SKU
сверяются в существующей карточке по Bundle ID.

## Перед выпуском

- [ ] В Apple Developer → Certificates, Identifiers & Profiles сверить оба App ID в
      исходной команде, Push Notifications у приложения и общий App Group у приложения
      и расширения. Если права менялись, обновить provisioning profiles для обоих
      targets. Проверить сертификат Apple Distribution и доступ существующего ключа
      App Store Connect для автоматической подписи и загрузки.
      [Права App ID и App Groups](https://developer.apple.com/help/account/identifiers/enable-app-capabilities/)
- [x] В [App Store Connect](https://appstoreconnect.apple.com/apps/6818282256) сохранено имя **Lemma — командный чат** для текущей локализации `ru`. Имя Lemma занято другой учётной записью. На устройстве остаётся Lemma.
- [x] Apple одобрила [версию 1.0 (16)](https://apps.apple.com/app/id6818282256). 15 декабря 2026 года App Store Connect подтвердил `READY_FOR_DISTRIBUTION`.
      [Редактирование карточки](https://developer.apple.com/help/app-store-connect/create-an-app-record/view-and-edit-app-information/)
      · [Привязка сборки к версии](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/)
- [x] Сохранены описание, категории, шесть скриншотов iPhone, возрастная анкета, права на контент,
      [поддержка](https://lemma.chat/support/), [сайт](https://lemma.chat/), [политика](https://lemma.chat/privacy/),
      данные для App Review и подключение к отдельному серверу. Приложение бесплатно.
- [x] App Privacy опубликована. Доступность включена в 174 регионах, материковый Китай исключён.
- [ ] Проверить статус продавца в ЕС. На 15 декабря для 27 стран App Store Connect возвращает `TRADER_STATUS_NOT_PROVIDED`. [Материалы выпуска](../store/README.md).
- [x] В экспортированном IPA 1.0 (14) проверены подпись, идентификаторы, общий App Group и production APNs. Версия и номер расширения совпадают с приложением. Символы dSYM сохранены отдельно.
- [x] Сборка 1.0 (14) прошла обработку TestFlight. Внутренняя группа получает обновления автоматически. При загрузке Apple выдала предупреждение 90725 о переходе на iOS 27 SDK с апреля 2027 года.
- [x] На iPhone со сборкой 14 пришёл push с иконкой Lemma и запасным текстом «Тестовое уведомление».
      На симуляторе воспроизвели ошибку чтения ключа из Keychain. В сборке 1.0 (15)
      расширение сначала ищет ключ в `coma.push:no-auth`, затем в `coma.push`.
      Подпись IPA, production APNs и общий App Group проверены. На iOS 18.2 и 26.4 прошли пять сценариев.
      Для повторной проверки на запущенном симуляторе выполнить из корня репозитория
      `bash apps/mobile/e2e/ios-push/run.sh <UDID>`. Тест использует отдельную группу и тестовый ключ.
- [x] 14 декабря 2026 года [сборка 1.0 (15)](https://appstoreconnect.apple.com/apps/6818282256/testflight/ios/221de0dc-c312-491f-85b6-8412bba4d677)
      прошла обработку и доступна прежней внутренней группе TestFlight (`IN_BETA_TESTING`).
      В отчёте Apple только предупреждение 90725. Инструкция для тестировщиков добавлена на русском.
- [x] На iPhone со сборкой 15 текст «Лем на связи» расшифровался. При нажатии из фона
      открылись «Чаты». Для удалённых уведомлений Expo заполняет `content.data` из
      `userInfo["body"]`. В сборке 16 расширение помещает туда маршрут и идентификаторы
      напоминания. На симуляторе iOS 26.4 проверены данные для «Важных», чата, напоминания
      и ошибки отложенной отправки, а также отклонение внешней ссылки.
- [x] 14 декабря 2026 года [сборка 1.0 (16)](https://appstoreconnect.apple.com/apps/6818282256/testflight/ios/d554e9d6-6141-4128-8077-9f99f9a379ce)
      стала доступна прежней внутренней группе TestFlight. Обработка завершилась без ошибок,
      осталось предупреждение 90725. В TestFlight добавлены шаги проверки перехода из фона.
- [x] 14 декабря 2026 года на iPhone после обновления до 1.0 (16) Lemma закрыли
      смахиванием. Уведомление «Лем проснулся 🐴» пришло с расшифрованным текстом.
      По нажатию приложение запустилось и открыло «Важные» (`/important`).
- [x] 14 декабря 2026 года сборка 1.0 (16) отправлена на TestFlight App Review
      для внешней группы Lemma Public Beta. Для ревью используется отдельная
      демосреда Apple. Эта проверка проходит отдельно от проверки для App Store.
- [ ] После одобрения проверить публичную ссылку Open to Anyone без дополнительного
      лимита. Установка через TestFlight не даёт доступа к пространствам Lemma.
- [ ] Для [1.0.1](../store/ru/ios-1.0.1.md) использовать существующий
      [процесс мобильных релизов](mobile-store-builds.md). Сверить следующий номер
      TestFlight и entitlement `aps-environment=production` у подписанного приложения,
      а также общий App Group у обоих targets. После обработки проверить, что внутренняя группа
      получила сборку автоматически. Для этой версии согласован только внутренний тест.
      [Внутренние тестировщики](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/)
      · [Внешние тестировщики](https://developer.apple.com/help/app-store-connect/test-a-beta-version/invite-external-testers/)
- [ ] Сверить на push relay production-ключ APNs действующей команды с доступом
      к `APNS_TOPIC=com.comamessenger.app` и `APNS_SANDBOX=false` для TestFlight.
      `COMA_PUSH_RELAY_URL` в сборке должен совпасть с адресом, который сервер
      возвращает в `mobile_relay_url`. Сохранить действующий адрес для старых сборок.
      [Настройки push relay](push-relay.md)
      · [Ключи APNs](https://developer.apple.com/documentation/usernotifications/establishing-a-token-based-connection-to-apns)
- [ ] На iPhone после обновления проверить сохранение входа и настроек, имя Lemma
      на домашнем экране и в запросах разрешений, переходы по `coma://`.
- [x] 14 декабря 2026 года на iPhone со сборкой 1.0 (16) свернули Lemma на вкладке
      «Чаты». Нажатие на новый push «Лем снова на связи 🐴» открыло «Важные» (`/important`).
      Для повторной проверки отправлять новый push после обновления и задавать разные тексты
      в зашифрованной и открытой частях уведомления.
- [x] На iPhone со сборкой 1.0 (16) нажатие на уведомление «Лем в чате 🐴» открыло
      личный чат «Claude (тест)». Сообщение создали через сервис сообщений Core на внутреннем
      сервере. Событие `message.created` прошло через штатную очередь уведомлений.
      Сервер отправил push с первой попытки и получил отметку о прочтении сообщения.
- [ ] Если выпуск включает Universal Links, включить Associated Domains для
      основного App ID, добавить `applinks:lemma.chat` в сборку и разместить по HTTPS
      `/.well-known/apple-app-site-association` с фактическим App ID и нужными путями.
      Проверить ссылки на устройстве с приложением и без него.
      [Associated Domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains)
