import { defineCatalog } from "../i18n/catalog";

export const authCatalog = defineCatalog(
  {
    browserJoined: "Вы в браузере",
    browserVoice:
      "Здесь можно читать и писать сообщения. Для записи голосовых откройте приложение Lemma. Войдите с почтой и паролем, которые только что использовали. Адрес пространства",
    openLemma: "Открыть Lemma",
    stayInBrowser: "Остаться здесь",
    installAndroid: "Как установить Lemma на Android",
    installIOS:
      "Для установки на iPhone понадобится приглашение в бета-тест Lemma и приложение",
    signIn: "Вход",
    workspaceLead: "{workspace} · рабочее пространство Lemma",
    authFooter: "Lemma · self-hosted",
    loadingSlow:
      "Сервер отвечает дольше обычного. Проверяем соединение — это может занять до минуты.",
    showPassword: "Показать пароль",
    hidePassword: "Скрыть пароль",
    recoveryLead: "Отправим ссылку для смены пароля на рабочий email.",
    recoverySentTitle: "Если адрес зарегистрирован, письмо уже в пути",
    recoverySentHint: "Ссылка действует 60 минут. Проверьте папку «Спам».",
    recoverySendAgain: "Отправить ещё раз",
    recoveryUnavailableTitle: "Обратитесь к администратору",
    recoveryUnavailableText:
      "В этом пространстве восстановление по email отключено. Администратор сбросит пароль вручную и передаст вам новый.",
    backToLoginShort: "Назад ко входу",
    loginFailedTitle: "Неверный email или пароль",
    loginFailedHint: "Проверьте раскладку и попробуйте ещё раз.",
    noServerConnection: "Нет соединения с сервером",
    passwordAgain: "Ещё раз",
    passwordProgress: "{count} из {minimum} символов",
    passwordStrong: "Надёжный",
    resetTitle: "Новый пароль",
    resetLead: "Для {workspace}",
    resetSubmit: "Сменить пароль",
    resetExpiredTitle: "Ссылка устарела или уже использована",
    resetExpiredHint: "Запросите новую ссылку — она действует 60 минут.",
    resetRequestNew: "Запросить новую ссылку",
    resetDoneTitle: "Пароль изменён",
    resetDoneText: "Все остальные сессии завершены. Войдите с новым паролем.",
    bootstrapLeadLong:
      "Сервер ещё не настроен. Укажите организацию и данные владельца — он получит все права и сможет пригласить остальных.",
    bootstrapTokenLabel: "Bootstrap token",
    bootstrapTokenOptional: "строка BOOTSTRAP_TOKEN из файла .env на сервере",
    bootstrapSectionOrganization: "Организация",
    bootstrapSectionOwner: "Владелец",
    bootstrapName: "Название",
    bootstrapSlug: "Slug",
    bootstrapSlugPrefix: "coma.app/",
    bootstrapSlugInvalid:
      "Только строчные латинские буквы, цифры и дефис. Предложение:",
    bootstrapOwnerName: "Имя",
    bootstrapHandle: "Handle",
    bootstrapHandleHint: "Короткое имя для упоминаний: @{handle}",
    bootstrapHandleInvalid:
      "Строчные латинские буквы, цифры, точка, дефис и подчёркивание, 2–32 символа",
    passwordMinimumHint: "Минимум {minimum} символов",
    creating: "Создаём…",
    bootstrapTokenRejected: "Bootstrap token не принят сервером",
    bootstrapTokenRejectedHint:
      "Скопируйте значение целиком: на сервере выполните grep BOOTSTRAP_TOKEN .env в каталоге установки. Введённые данные сохранены.",
    joinTitle: "Присоединиться",
    joinDisplayNameInvalid: "Введите имя длиной от 1 до 120 символов.",
    joinHandleHint:
      "Никнейм пишите латиницей, например anna_23. От 2 до 32 символов.",
    joinHandleInvalid:
      "Начните с латинской буквы или цифры. Дальше можно добавить точку, дефис или подчёркивание. Всего от 2 до 32 символов.",
    joinHandleTaken: "Этот никнейм уже занят. Выберите другой.",
    joinPasswordTooLong: "Пароль слишком длинный. Сократите его до 1024 байт.",
    invitationInvalidTitle: "Приглашение недействительно",
    invitationInvalidText:
      "Срок действия истёк, ссылку уже использовали или отозвали. Если у вас несколько писем, откройте последнее.",
    goToLogin: "Перейти ко входу",
  },
  {
    browserJoined: "You’re in the browser",
    browserVoice:
      "You can read and write here. To record voice messages, open the Lemma app and sign in with the same email and password. Your workspace address is",
    openLemma: "Open Lemma",
    stayInBrowser: "Stay here",
    installAndroid: "How to install Lemma on Android",
    installIOS:
      "To install Lemma on iPhone you need a Lemma beta invitation and",
    signIn: "Sign in",
    workspaceLead: "{workspace} · Lemma workspace",
    authFooter: "Lemma · self-hosted",
    loadingSlow:
      "The server is responding slower than usual. Checking the connection — this can take up to a minute.",
    showPassword: "Show password",
    hidePassword: "Hide password",
    recoveryLead: "We will email a password reset link to your work address.",
    recoverySentTitle: "If the address is registered, the email is on its way",
    recoverySentHint:
      "The link is valid for 60 minutes. Check your spam folder.",
    recoverySendAgain: "Send again",
    recoveryUnavailableTitle: "Contact your administrator",
    recoveryUnavailableText:
      "Email recovery is disabled in this workspace. An administrator will reset the password manually and hand you a new one.",
    backToLoginShort: "Back to sign in",
    loginFailedTitle: "Wrong email or password",
    loginFailedHint: "Check the keyboard layout and try again.",
    noServerConnection: "No connection to the server",
    passwordAgain: "Once more",
    passwordProgress: "{count} of {minimum} characters",
    passwordStrong: "Strong",
    resetTitle: "New password",
    resetLead: "For {workspace}",
    resetSubmit: "Change password",
    resetExpiredTitle: "The link has expired or was already used",
    resetExpiredHint: "Request a new link — it is valid for 60 minutes.",
    resetRequestNew: "Request a new link",
    resetDoneTitle: "Password changed",
    resetDoneText:
      "All other sessions were signed out. Sign in with the new password.",
    bootstrapLeadLong:
      "The server is not set up yet. Enter the organization and the owner — they get every permission and can invite the rest.",
    bootstrapTokenLabel: "Bootstrap token",
    bootstrapTokenOptional: "BOOTSTRAP_TOKEN from the .env file on the server",
    bootstrapSectionOrganization: "Organization",
    bootstrapSectionOwner: "Owner",
    bootstrapName: "Name",
    bootstrapSlug: "Slug",
    bootstrapSlugPrefix: "coma.app/",
    bootstrapSlugInvalid:
      "Lowercase latin letters, digits and dashes only. Suggestion:",
    bootstrapOwnerName: "Name",
    bootstrapHandle: "Handle",
    bootstrapHandleHint: "A short name for mentions: @{handle}",
    bootstrapHandleInvalid:
      "Lowercase latin letters, digits, dot, dash and underscore, 2–32 characters",
    passwordMinimumHint: "At least {minimum} characters",
    creating: "Creating…",
    bootstrapTokenRejected: "The server rejected the bootstrap token",
    bootstrapTokenRejectedHint:
      "Copy the whole value: run grep BOOTSTRAP_TOKEN .env in the installation directory on the server. Your input is preserved.",
    joinTitle: "Join",
    joinDisplayNameInvalid: "Enter a name between 1 and 120 characters.",
    joinHandleHint:
      "Use 2–32 characters in the Latin alphabet, for example anna_23.",
    joinHandleInvalid:
      "Start with a Latin letter or digit. Dots, hyphens and underscores are allowed after the first character. Use 2–32 characters.",
    joinPasswordTooLong: "This password is too long. Use at most 1024 bytes.",
    joinHandleTaken: "This handle is already taken",
    invitationInvalidTitle: "This invitation is no longer valid",
    invitationInvalidText:
      "This link has expired, was already used or was revoked. If you received multiple emails, open the latest one.",
    goToLogin: "Go to sign in",
  },
);
