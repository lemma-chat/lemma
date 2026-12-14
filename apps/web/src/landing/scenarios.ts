import type { Chat, ChatMember, Message } from "@comamessenger/core";

const now = new Date();
export function todayAt(hour: number, minutes = 0) {
  return new Date(new Date(now).setHours(hour, minutes, 0, 0)).toISOString();
}
export const demoTime = new Date(todayAt(10, 15));
// Keep the example timeline chronological even when the visitor writes at night.
export function demoNow() {
  return new Date(
    demoTime.getTime() + Date.now() - now.getTime(),
  ).toISOString();
}
export const members: ChatMember[] = [
  ["Анна Смирнова", "anna"],
  ["Катя Орлова", "katya"],
  ["Миша Волков", "misha"],
  ["Лем", "lem"],
].map(([display_name, handle], i) => ({
  actor_id: "00000000-0000-4000-8000-00000000000" + (i + 1),
  type: i === 3 ? "agent" : "user",
  display_name,
  handle,
  role: "member",
  title: "",
  joined_at: todayAt(8),
  status_emoji: "",
  status_text: "",
  status_expires_at: null,
  avatar_version: 0,
}));
export const [me, katya, misha, lem] = members;
export const authorOf = (message: Message) =>
  members.find((m) => m.actor_id === message.actor_id)!;
export const rooms = ["Инструкторы · зал", "Бассейн", "Правила клуба"];
export const rules = [
  "Заявку на заморозку оформляют лично на стойке клуба до начала выбранного периода.",
  "Перед первой тренировкой познакомьтесь с группой, покажите зал и проверьте инвентарь.",
];
export const questions = [
  [
    "Кто подменит меня в пятницу в 18:00?",
    "Во сколько обсудим график на неделю?",
  ],
  ["Обновить расписание бассейна", "Сдать отчёт за неделю"],
  ["Как заморозить абонемент?", "Где памятка тренера?"],
];
export type Line = Message & { attachments?: File[]; source?: number };
export function line(
  room: number,
  from: ChatMember,
  body: string,
  extra: Partial<Line> = {},
): Line {
  const id = crypto.randomUUID();
  return {
    id,
    chat_id: String(room),
    actor_id: from.actor_id,
    client_msg_id: id,
    body,
    type: "text",
    body_format: "markdown",
    version: 1,
    created_seq: 1,
    created_at: demoNow(),
    mentioned_actor_ids: [],
    thread_reply_count: 0,
    files: [],
    ...extra,
  };
}
export function initial(room: number, alt: number) {
  const item = questions[room][alt];
  if (room === 0)
    return [
      line(
        room,
        katya,
        alt
          ? "Когда удобнее обсудить выходные?"
          : "Коллеги, у кого есть окно в пятницу вечером?",
        { created_at: todayAt(9, 35) },
      ),
      line(
        room,
        misha,
        alt
          ? "Новое расписание уже на доске. Осталось сверить выходные."
          : "В пятницу у нас две группы. Первую веду я.",
        { created_at: todayAt(9, 39) },
      ),
      line(room, katya, item, { created_at: todayAt(9, 41), type: "request" }),
    ];
  if (room === 1)
    return [
      line(
        room,
        misha,
        alt
          ? "Как у нас с отчётом за неделю?"
          : "Успеем обновить расписание до обеда?",
        { created_at: todayAt(9, 38) },
      ),
      line(
        room,
        katya,
        alt
          ? "Я внесла посещаемость за пятницу в таблицу."
          : "Детскую группу перенесли на 16:00. Анна, поправишь расписание?",
        { created_at: todayAt(9, 42) },
      ),
      line(room, misha, item, { created_at: todayAt(9, 43), type: "task" }),
    ];
  return [
    line(room, katya, item, { created_at: todayAt(9, 44) }),
    line(
      room,
      lem,
      alt
        ? "В базе знаний, в разделе «Новым сотрудникам». Вот памятка для первой тренировки."
        : "Подайте заявку на стойке клуба до того дня, с которого хотите заморозить абонемент.",
      { created_at: todayAt(9, 46), source: alt },
    ),
  ];
}

export function chatSummary(room: number, last: Line): Chat {
  const name = rooms[room];
  return {
    id: String(room),
    kind: "group",
    visibility: "private",
    name,
    display_name: name,
    topic: "",
    role: "member",
    created_at: todayAt(8),
    avatar_seed: name,
    avatar_version: 0,
    notify_level: "default",
    muted_until: null,
    last_activity_seq: 1,
    last_message_at: last.created_at,
    last_message: {
      ...last,
      actor_display_name: authorOf(last).display_name,
      deleted: false,
    },
  };
}

// Scripted and entirely local. Never send the visitor's input to a model.
export function respond(room: number, text: string, alt: number) {
  const reply = (body: string, source?: number) =>
    line(room, lem, body, { source });
  const s = text.toLowerCase().replaceAll("ё", "е");
  if (/мороз|абонем|правил/.test(s))
    return reply(
      "Оформите заявку на стойке до начала заморозки. Вот нужный пункт.",
      0,
    );
  if (/памят|перв.{1,8}трен|нович/.test(s))
    return reply("Нашёл памятку в разделе «Новым сотрудникам».", 1);
  if (/цен|стоит|бесплат/.test(s))
    return reply(
      "Lemma можно установить бесплатно. Команда оплачивает сервер и выбранную ИИ-модель, если она нужна.",
    );
  if (/установ|сервер|docker/.test(s))
    return reply(
      "Понадобятся сервер с Docker Compose и домен. Ссылка на инструкцию есть в разделе «Свой сервер» ниже.",
    );
  if (room === 0 && !alt && /не смогу|не могу|занят[аы]/.test(s))
    return reply(
      "Отметьте «Не смогу» в запросе Кати, чтобы она знала, кто ещё свободен.",
    );
  if (room === 0 && !alt && /могу выйти|подменю|я могу|выйду/.test(s))
    return reply(
      "Нажмите «Я могу выйти» в запросе Кати. Она увидит ваш ответ в списке участников.",
    );
  if (/привет|здравств|добры[йе]|^hi\b|hello/.test(s))
    return reply(
      "Привет, Анна! Подсказать, кто ведёт занятия в пятницу или как заморозить абонемент?",
    );
  if (/спасиб|благодар/.test(s)) return reply("Пожалуйста, Анна!");
  if (/отч[её]т/.test(s))
    return reply(
      "Отчёт за неделю ждут сегодня до 17:00. Катя уже внесла посещаемость в таблицу.",
    );
  if (/бассейн|расписан|групп/.test(s))
    return reply(
      "Тренировка детской группы в бассейне теперь в 16:00. Расписание нужно обновить до полудня.",
    );
  if (
    /график|встреч|обсуд/.test(s) ||
    (room === 0 && alt && /когда|сколько/.test(s))
  )
    return reply(
      "Катя предложила два окна для встречи, в 10:00 и 15:00. Выберите время в её запросе.",
    );
  if (/смен|зал|пятниц|подмен|во сколько/.test(s))
    return reply(
      "Первую группу в пятницу ведёт Миша. Катя ищет замену на 18:00 в зале.",
    );
  if (/можешь|умеешь|помощ/.test(s))
    return reply(
      "В этом демо я знаю расписание бассейна, смены в пятницу и правила заморозки абонемента.",
    );
  return reply(
    "В демо я отвечаю по сценарию. Спросите, например, «Когда тренировка в бассейне?» или «Где памятка тренера?»",
  );
}
