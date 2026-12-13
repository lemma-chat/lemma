# Lemma в Google Play

Сверка на 14 декабря 2026 года. Команды сборки и подписи описаны в [инструкции мобильного выпуска](mobile-store-builds.md).

## Чеклист выпуска

- [x] **Google Play.** Для существующего приложения `com.comamessenger.app` сохранены название Lemma и оба описания `ru-RU` ниже. Данные подтверждены повторным чтением Android Publisher API.
- [ ] Проверить доступ к продакшену и условия закрытого тестирования в Play Console. [Требования к тесту](https://support.google.com/googleplay/android-developer/answer/14151465?hl=ru)
- [ ] **Название и обновление.** Expo берёт имя лаунчера `Lemma` из `app.config.ts`. В Play Console владелец добавляет графику, политику конфиденциальности, сведения о данных и доступ для проверки. На Android установите следующую сборку поверх сборки из того же канала и проверьте сохранение входа. Для обновления нужны тот же `com.comamessenger.app`, та же подпись приложения и больший `versionCode`. [Поля карточки](https://support.google.com/googleplay/android-developer/answer/9859152?hl=ru)
- [ ] **Firebase.** Firebase CLI подтвердил проект `comamessenger` (видимое имя `ComaMessenger`) и активное Android-приложение `Coma Android` для `com.comamessenger.app`. Локальный `google-services.json` совпадает по Project ID и package name. Для новой сборки сохраните эти Firebase-регистрацию и конфигурацию. Имена проекта и приложения в Firebase можно сверить отдельно от имени карточки Play. [Конфигурация Android](https://firebase.google.com/docs/android/troubleshooting-faq)
- [ ] **FCM.** В `comamessenger` включён `fcm.googleapis.com`, `https://push.coma-chat.com/healthz` вернул 204. Relay отправляет data-only сообщения через FCM HTTP v1 с учётными данными из `FCM_CREDENTIALS_FILE`. На устройстве после обновления проверьте регистрацию и одно уведомление в фоне с открытием нужного чата. Для регистрации URL relay в сборке и в конфигурации сервера должны совпадать. [FCM HTTP v1](https://firebase.google.com/docs/cloud-messaging/send/v1-api)
- [ ] **OAuth.** В Android-клиенте нет входа через Google. В локальной конфигурации Firebase у Android-пакета нет OAuth-клиентов. OAuth 2.0 используется серверным сервисным аккаунтом FCM, поэтому для переименования клиентские OAuth-настройки не требуются. При приёмке проверьте обычный вход на сервер организации. [Авторизация FCM](https://firebase.google.com/docs/cloud-messaging/send/v1-api)
- [ ] **Ссылки.** Схема `coma://` используется для приглашений. `https://coma-chat.com/open` и `https://coma-chat.com/.well-known/assetlinks.json` при проверке вернули HTML. Лендинг на `lemma.chat` работает по HTTPS. Проверенных Android App Links для нового домена пока нет. Перед переходом настройте страницу `/open`, `/.well-known/assetlinks.json` с SHA-256 сертификата **Play App Signing** и `autoVerify` в конфигурации Expo. Проверьте переход с приложением из Play и без него. [Настройка Android App Links](https://developer.android.com/training/app-links/configure-assetlinks)

## Карточка `ru-RU`

**Название**

Lemma

**Краткое описание**

Чаты, задачи и база знаний для команды на сервере вашей организации.

**Полное описание**

Lemma помогает команде общаться, распределять задачи и хранить рабочие знания. Ведите личные и групповые чаты, обсуждайте вопросы в тредах, отправляйте файлы, фото и голосовые сообщения.

Назначайте задачи коллегам, ставьте напоминания и собирайте ответы в опросах. Открывайте инструкции и другие материалы команды в базе знаний.

Для входа укажите адрес сервера Lemma и используйте учётную запись вашей организации. Если у вас ещё нет доступа, попросите администратора прислать приглашение.
