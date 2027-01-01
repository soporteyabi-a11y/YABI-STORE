---
name: "YA'BY STORE — Digital Tech"
description: "Sistema de diseño técnico, luminoso y de alto contraste para YA'BY STORE, tienda colombiana de artículos tecnológicos y accesorios."
---

## Overview

YA'BY STORE (Digital Ya'bi — *Alegría que se expande*) es una tienda de tecnología y accesorios varios en Colombia. La interfaz combina una base clara y espaciosa con acentos en azul cobalto eléctrico y cian tecnológico inspirados en el emblema de la marca, logrando una estética **Corporate / Modern** limpia, confiable y rápida de escanear para compradores de gadgets, audio, carga rápida y periféricos.

## Colors

La paleta parte del azul cobalto eléctrico (`#0041A7` / `#0057D9`) y el cian luminoso (`#00658D` / `#41BEFD`) del logotipo de Digital Ya'bi, equilibrados sobre superficies claras neutras (`#FAF8FF` y `#FFFFFF`) para garantizar legibilidad y protagonismo de las fotografías de producto. Los tonos oscuros de la marca (`#001848`, `#002B74`) se reservan para el bloque hero y elementos de alto impacto.

- **Primary:** Azul cobalto eléctrico para botones principales, precios destacados y estados activos.
- **Secondary:** Cian tecnológico para insignias de envío, etiquetas de categoría y acentos secundarios.
- **Tertiary:** Naranja técnico para alertas de stock limitado o promociones puntuales.
- **Surface:** Blanco puro y lavanda-gris muy suave para jerarquía tonal sin bordes pesados.

```yaml
colors:
  brand-navy: "#001848"
  brand-cobalt: "#0057D9"
  brand-cyan: "#00A3E0"
  success: "#137333"
  on-success: "#FFFFFF"
  warning: "#B06000"
  on-warning: "#FFFFFF"
  light:
    primary: "#0041A7"
    on-primary: "#FFFFFF"
    primary-container: "#0057D9"
    on-primary-container: "#D1DBFF"
    secondary: "#00658D"
    on-secondary: "#FFFFFF"
    secondary-container: "#41BEFD"
    on-secondary-container: "#004B69"
    tertiary: "#852A00"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#AD3900"
    on-tertiary-container: "#FFD2C3"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#FAF8FF"
    on-background: "#191B23"
    surface: "#FAF8FF"
    surface-dim: "#D9D9E4"
    surface-bright: "#FAF8FF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F2F3FE"
    surface-container: "#EDEDF8"
    surface-container-high: "#E7E7F2"
    surface-container-highest: "#E1E2ED"
    on-surface: "#191B23"
    surface-variant: "#DFE2F3"
    on-surface-variant: "#424654"
    outline: "#737686"
    outline-variant: "#C3C6D7"
    inverse-surface: "#2E3038"
    inverse-on-surface: "#F0F0FB"
    inverse-primary: "#B2C5FF"
  dark:
    primary: "#B2C5FF"
    on-primary: "#002B74"
    primary-container: "#0057D9"
    on-primary-container: "#D1DBFF"
    secondary: "#81CFFF"
    on-secondary: "#00344B"
    secondary-container: "#00A3E0"
    on-secondary-container: "#00354C"
    tertiary: "#FFB59B"
    on-tertiary: "#5B1A00"
    tertiary-container: "#AD3900"
    on-tertiary-container: "#FFD2C3"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#11131B"
    on-background: "#E1E2ED"
    surface: "#11131B"
    surface-dim: "#11131B"
    surface-bright: "#373941"
    surface-container-lowest: "#0C0E15"
    surface-container-low: "#191B23"
    surface-container: "#1D1F27"
    surface-container-high: "#272A32"
    surface-container-highest: "#32343D"
    on-surface: "#E1E2ED"
    surface-variant: "#424654"
    on-surface-variant: "#C3C6D7"
    outline: "#8D90A0"
    outline-variant: "#424654"
    inverse-surface: "#E1E2ED"
    inverse-on-surface: "#2E3038"
    inverse-primary: "#0055D4"
```

## Typography

El sistema tipográfico usa **Alatsi** (sans-serif geométrica) para titulares y precios destacados con carácter tecnológico, **Instrument Sans** para textos de interfaz, descripciones y navegación por su alta legibilidad, y **Source Code Pro** para códigos de referencia (SKU), especificaciones técnicas y números de pedido.

```yaml
typography:
  display-lg:
    fontFamily: "Alatsi"
    fontSize: 44px
    fontWeight: 400
    lineHeight: 50px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Alatsi"
    fontSize: 30px
    fontWeight: 400
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Alatsi"
    fontSize: 34px
    fontWeight: 400
    lineHeight: 40px
    letterSpacing: -0.25px
  headline-lg-mobile:
    fontFamily: "Alatsi"
    fontSize: 24px
    fontWeight: 400
    lineHeight: 30px
    letterSpacing: 0px
  headline-md:
    fontFamily: "Alatsi"
    fontSize: 24px
    fontWeight: 400
    lineHeight: 30px
    letterSpacing: 0px
  title-lg:
    fontFamily: "Instrument Sans"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: 0px
  title-md:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

La tienda utiliza una grilla fluida en móvil (`<768px`, 1 o 2 columnas con menú tipo drawer) y un contenedor centrado de máximo `1280px` en escritorio con grilla de 12 columnas. Toda la escala de espaciado sigue múltiplos de `4px` y `8px` para alinear tarjetas de producto, filtros y barras de navegación.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 24px
```

## Elevation & Depth

Se emplea **jerarquía tonal** (`surface` → `surface-container-lowest` para tarjetas de producto y `surface-container-low` para barras de filtros y resúmenes), acompañada de bordes sutiles de 1px (`outline-variant`) y sombras ambientales muy suaves únicamente en elementos flotantes como el drawer del carrito o menús desplegables.

## Shapes

Esquinas redondeadas modernas y consistentes: `12px` (`md`) para tarjetas de producto y campos de búsqueda, `9999px` (`full`) para píldoras de categoría y botones de acción rápida, y `16px` (`lg`) para el bloque hero y contenedores destacados.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Las transiciones son rápidas y precisas: cambios de estado en botones y tarjetas ocurren en `120ms` (`ease-out`), mientras que la apertura de paneles o drawers usa `220ms` con desaceleración suave. Solo se animan `transform`, `opacity` y color, respetando `prefers-reduced-motion`.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tono de voz:** Cercano, claro y experto en tecnología, en **español de Colombia** (uso natural de "tú", precios en pesos colombianos `$ 189.900`, menciones a envíos nacionales y garantía). Sin tecnicismos innecesarios ni frases genéricas de relleno.
- **Capitalización:** Tipo oración (*Sentence case*) en titulares, botones y etiquetas; nombres propios de marca y modelos en su formato oficial.
- **Botones y acciones:** Verbos directos orientados al resultado (`Agregar al carrito`, `Ver catálogo`, `Filtrar por categoría`, `Finalizar compra`).
- **Estados:** Mensajes claros y accionables cuando no hay resultados de búsqueda (`No encontramos productos para tu búsqueda. Limpia los filtros para ver todo el catálogo.`).
- **Números y moneda:** Pesos colombianos con punto de miles y sin decimales (`$ 249.900`), usando `tabular-nums`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Searchbar** → `@components/searchbar.html` — `searchbar-standard`, `searchbar-with-suggestions`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
