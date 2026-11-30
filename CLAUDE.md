# MilFi · instrucciones para Claude Code

## Diseño e interacción (política permanente)

Dos skills del proyecto, instaladas en `.claude/skills/`, son obligatorias:

- **Antes de cualquier trabajo frontend** (pantallas, componentes, estilos), lee y
  aplica `design-taste-frontend` (Taste Skill 2.5.1, `.claude/skills/design-taste-frontend/SKILL.md`).
- **Antes de implementar interacciones** (botones, estados, transiciones,
  animaciones, carga y error), lee y aplica `emil-design-eng`
  (`.claude/skills/emil-design-eng/SKILL.md`).
- No las sustituyas por estilos genéricos ni por plantillas propias.
- No omitas la evaluación visual: capturas reales (Chromium) a 320, 390, 768, 834,
  1280, 1440 y 1920 px de lo que cambió, revisadas una por una.
- Un trabajo no está terminado solo porque compila o pasa las pruebas: también
  tiene que verse bien.

### Cómo aplicarlas en MilFi

Taste Skill está pensada para sitios de empresa. En MilFi, que es una aplicación
financiera privada, se aplican sus reglas de sistema y no las de página de
marketing:

- Sí se aplican: un solo sistema (botones, tarjetas, radios y enlaces iguales),
  bordes iguales, objetivos táctiles de 44 px, sin scroll lateral a 320 px,
  contraste AA, nada que aparezca con el scroll, foco visible, encabezados en orden
  y textos cortos y concretos.
- No se aplican: héroes, fotografías, «momentos», efectos ni su `gate.mjs` de
  páginas estáticas.
- La paleta y la fuente aprobadas de MilFi (`src/index.css`) mandan sobre la regla
  «sin violeta» de la skill: `--color-secundario` forma parte de la identidad.

De Emil Design Engineering:

- Respuesta al pulsar con `active:scale-[0.97]`, animando solo `transform` y
  `opacity`.
- Curva `ease-snappy` (`--ease-snappy` en `src/index.css`) y duraciones de 150 a
  250 ms (hasta 500 ms en hojas y modales).
- Ninguna animación en acciones de teclado ni en cosas que se ven decenas de veces
  al día.
- Respetar `prefers-reduced-motion`.

### Instalación en una computadora nueva

Las skills viven solo en local, en `.claude/skills/`, que está en `.gitignore`. No
se versionan ni se edita su contenido, y no se usa `skills-lock.json`. Antes del
primer trabajo frontend, desde la raíz del proyecto:

```bash
npx skills@latest ls -a claude-code    # comprobar si ya están
npx skills@latest add Leonxlnx/taste-skill --skill design-taste-frontend --agent claude-code --copy
npx skills@latest add emilkowalski/skills --skill emil-design-eng --agent claude-code --copy
```

| Skill | Alias | Origen oficial | Versión instalada |
|---|---|---|---|
| `design-taste-frontend` (carpeta original `taste-skill`) | `@design-taste-frontend` | https://github.com/Leonxlnx/taste-skill | 2.5.1 |
| `emil-design-eng` | `@emil-design-eng` | https://github.com/emilkowalski/skills | rama `main` |

- **Alternativa sin red:** si tienes los ZIP de esos repositorios
  (`taste-skill-main.zip`, `skills-main.zip`), extráelos en una carpeta temporal y
  usa esa carpeta en lugar del repositorio:
  `npx skills@latest add <carpeta> --skill <nombre> --agent claude-code --copy`.
- **Comprobación:** existen `.claude/skills/design-taste-frontend/SKILL.md` y
  `.claude/skills/emil-design-eng/SKILL.md`. Léelos completos antes de trabajar en
  el frontend.

ESLint ignora `.claude` (`eslint.config.js`), porque los scripts internos de las
skills no forman parte de MilFi.

## Datos y seguridad

- Nunca escribas, migres ni importes contra la base real de Supabase sin
  autorización explícita.
- No relajes la RLS ni uses claves privilegiadas.
- No uses el Excel real (`~/milfi-datos`) como fixture ni copies sus datos: las
  pruebas usan datos inventados.
- La aritmética monetaria se hace con cadenas exactas (`src/domain/amounts.js`);
  `Number()` solo se usa para la geometría de los gráficos.
