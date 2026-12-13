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
| Версия в Expo и источник номера сборки   | `0.1.0`, `COMA_BUILD_NUMBER` из release-процесса                    |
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
- [ ] Согласовать версию перед отправкой на проверку. У черновика App Store версия `1.0`, у тестового приложения в Expo — `0.1.0`.
      [Редактирование карточки](https://developer.apple.com/help/app-store-connect/create-an-app-record/view-and-edit-app-information/)
      · [Привязка сборки к версии](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/)
- [ ] В карточке уже есть описание, [поддержка](https://lemma.chat/support/) и [сайт](https://lemma.chat/). Для App Review добавить скриншоты, возрастной рейтинг, сведения
      App Privacy и политику конфиденциальности. Указать адрес доступного демо-сервера, тестовую учётную
      запись и шаги входа через экран подключения.
- [ ] Для следующей сборки использовать существующий
      [процесс мобильных релизов](mobile-store-builds.md). Сверить следующий номер
      TestFlight и entitlement `aps-environment=production` у подписанного приложения,
      а также общий App Group у обоих targets. После обработки назначить сборку
      внутренней группе. Для внешней группы заполнить сведения о тестировании и
      пройти TestFlight App Review для первой внешней сборки.
      [Внутренние тестировщики](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/)
      · [Внешние тестировщики](https://developer.apple.com/help/app-store-connect/test-a-beta-version/invite-external-testers/)
- [ ] Сверить на push relay production-ключ APNs действующей команды с доступом
      к `APNS_TOPIC=com.comamessenger.app` и `APNS_SANDBOX=false` для TestFlight.
      `COMA_PUSH_RELAY_URL` в сборке должен совпасть с адресом, который сервер
      возвращает в `mobile_relay_url`. Сохранить действующий адрес для старых сборок.
      [Настройки push relay](push-relay.md)
      · [Ключи APNs](https://developer.apple.com/documentation/usernotifications/establishing-a-token-based-connection-to-apns)
- [ ] На iPhone обновить предыдущую TestFlight-сборку поверх установленной.
      Проверить сохранение входа и настроек, имя Lemma на домашнем экране и в
      запросах разрешений, расшифровку тестового push в фоне и при закрытом
      приложении, открытие нужного чата по уведомлению и переходы по `coma://`.
- [ ] Если выпуск включает Universal Links, включить Associated Domains для
      основного App ID, добавить `applinks:lemma.chat` в сборку и разместить по HTTPS
      `/.well-known/apple-app-site-association` с фактическим App ID и нужными путями.
      Проверить ссылки на устройстве с приложением и без него.
      [Associated Domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains)
