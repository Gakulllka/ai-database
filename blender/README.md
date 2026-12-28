# Blender

Пакет для моделирования и анимации в Blender. Навык
[`blender-asset-workflow`](skills/blender-asset-workflow/SKILL.md) помогает
проверить сетку и UV, подключить текстуру, снять сопоставимые рендеры и
проверить экспорт, в том числе
[GLB с деталями из Geometry Nodes](skills/blender-asset-workflow/references/geometry-nodes-export.md).
Для работы нужен доступный Blender. Для управления открытой сценой можно
использовать отдельно подключённый MCP.

Для полного пути от брифа и 2D-эталона до редактируемой сцены используй
[`text-to-3d-model`](skills/text-to-3d-model/SKILL.md). В нём есть памятка по
моделированию кисти и проверке позы.

Для создания и доводки формы используй
[`blender-hard-soft-modeling`](skills/blender-hard-soft-modeling/SKILL.md).
Он ведёт от силуэта и пропорций к фаскам, стыкам и проверке движения.
Пакет также устанавливает роль Codex `blender-3d-artist` для задач по созданию
и доработке 3D-ассетов.

Для низкополигонального персонажа по рисунку сетки используй
[`blender-low-poly-character`](skills/blender-low-poly-character/SKILL.md).
В нём разобраны профиль головы, перенос рисунка на готовую сетку
и поиск растяжений в движении на примере телохранителя.
Второй пример показывает, как создать [Барона в том же стиле](skills/blender-low-poly-character/references/baron.md),
перенести [ходьбу и ожидание с тростью](skills/blender-low-poly-character/references/cane-walk.md)
и настроить [WASD и сопровождение в Three.js](skills/blender-low-poly-character/references/escort.md).

Для проверки состава одного GLB или вариантов внутри ZIP смотри
[анализ перед импортом](skills/text-to-3d-model/references/glb-intake.md).
Для слоёв, сменных деталей и глаз используй
[параметрическое моделирование](skills/text-to-3d-model/references/parametric-character.md).

Для игровых циклов, мимики, контакта с опорой и переноса движения в GLB используй
[game-animation-3d](skills/game-animation-3d/SKILL.md).
[Учебная сцена](skills/game-animation-3d/references/blender-study.md) воспроизводится в Blender
без сторонней модели. Команды запускай из каталога соответствующего навыка в
`.database/library/blender/skills/` или в исходном пакете.

Для художественной переработки текстур и разбора движений используй навыки
`model-texture-restyle` и `blender-motion-state-inspection` из пакета
[design](../design/README.md).
