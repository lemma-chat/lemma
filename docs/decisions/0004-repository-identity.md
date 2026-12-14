# ADR-0004: организация, репозиторий и Go module path

- Статус: принято
- Дата: 2026-08-18

## Перенос в декабре 2026 года

Проект называется **Lemma**. Репозиторий переехал в [lemma-chat/lemma](https://github.com/lemma-chat/lemma). Прежний путь Go-модуля сохранён для совместимости. Используйте [инструкцию по переносу](../runbooks/lemma-github.md) при работе с образами и старыми выпусками.

## Исходное решение

- GitHub organization: `ComaMessenger`.
- Основной репозиторий: `ComaMessenger/comamessenger`.
- Канонические URL и module paths записываются в нижнем регистре.
- Go module внутри каталога `core/`: `github.com/comamessenger/comamessenger/core`.
- Основная ветка: `main`.

## Последствия

- Публичные импорты Go совпадают с расположением `core/go.mod`.
- Перенос или переименование репозитория после первых публичных релизов считается breaking operational change и требует migration guide.
