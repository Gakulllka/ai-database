# Подборка «Визуал»

Ниже перечислены 15 навыков из снимка `visual-project-skills-2026-11-18.zip`.
Они входят в [пакет `design`](../../pack.json), в котором сейчас 27 навыков.

## Подключение

Выполни команды из корня чистой копии Database с папками `common` и `design`
одной ревизии. Укажи абсолютный путь к проекту.

```text
node common/tools/database.mjs setup --project "<абсолютный путь к проекту>" --pack design
node common/tools/database.mjs check --project "<абсолютный путь к проекту>"
```

`setup` подключает весь `design` вместе с `common` и сохраняет ранее подключённые
пакеты. В исходной копии навыки находятся в `design/skills/`. В проекте Codex
открывает их через `.agents/skills/`. Полные инструкции находятся в
`.database/library/design/skills/`.

## Навыки

- Стили · [Кислотный пластилин](../../skills/acid-clay/SKILL.md),
  [Взрослый комикс](../../skills/adult-comic/SKILL.md),
  [Ботаническая механика](../../skills/botanical-mechanics/SKILL.md),
  [Грязный хоррор](../../skills/dirty-horror/SKILL.md),
  [Инди-гротеск](../../skills/indie-grotesque/SKILL.md),
  [Ink Punk](../../skills/ink-punk/SKILL.md),
  [Бумажный театр снов](../../skills/paper-dream-theatre/SKILL.md),
  [Поп-анимация](../../skills/pop-animation/SKILL.md).
- Процессы · [Выбор процесса](../../skills/visual-design-base/SKILL.md),
  [игровой арт](../../skills/game-art-production/SKILL.md),
  [арт для новелл](../../skills/visual-novel-art/SKILL.md),
  [смена текстур](../../skills/model-texture-restyle/SKILL.md),
  [развитие стиля](../../skills/visual-style-development/SKILL.md),
  [практика](../../skills/visual-design-practice/SKILL.md) и
  [оценка качества](../../skills/visual-quality-review/SKILL.md).

Применяй художественные правила к выбранному пользователем направлению.
Смена текстур сохраняет экспериментальный статус.

Рабочая история и полные галереи хранятся в исходном архиве проекта.
В подборку входят рабочие инструкции, собственные изображения с указанными
ролями, отобранные примеры, шаблоны и
[растровый анализатор](../../skills/game-art-production/scripts/inspect_asset.py).
Пути в манифестах с началом `design/assets/` отсчитывай от корня копии Database.
В подключённом проекте используй `.database/library/` как корень для этих путей.
[Ресурсы в Database](https://github.com/Gakulllka/ai-database/tree/database/design/assets/visual-project-skills).

Фотографии из исходного набора поз, пользовательский скриншот и материалы
реконструкций со сторонними изображениями доступны в исходном архиве.
Заметки о них сохранены в навыках.
