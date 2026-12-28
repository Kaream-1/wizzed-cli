---
version: alpha
name: Shelf
description: A small library that lends books to its neighbours.
component-library: none
colors:
  primary: "#1f5f4a"
  on-primary: "#ffffff"
  surface: "#fbfaf6"
  text: "#22302b"
  quiet: "#55635d"
  line: "#7d8a84"
  alert: "#9c2f1f"
typography:
  title:
    fontFamily: Georgia
    fontSize: 32px
    fontWeight: 700
    lineHeight: 1.3
  heading:
    fontFamily: Georgia
    fontSize: 22px
    fontWeight: 700
    lineHeight: 1.3
  body:
    fontFamily: Verdana
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
  small:
    fontFamily: Verdana
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.6
rounded:
  control: 6px
  card: 12px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
components:
  button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "{spacing.sm}"
  card:
    backgroundColor: "{colors.on-primary}"
    textColor: "{colors.text}"
    rounded: "{rounded.card}"
    padding: "{spacing.md}"
  note:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.quiet}"
    typography: "{typography.small}"
  field:
    backgroundColor: "{colors.on-primary}"
    textColor: "{colors.text}"
  warning:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.alert}"
  divider:
    backgroundColor: "{colors.line}"
---
# Shelf

## Overview
Calm and readable, like the reading room of a small library.

## Colors
Green carries every action. Red appears only where something is overdue.

## Typography
Titles in Georgia, everything else in Verdana.

## Layout
One column on a phone, two from 720 pixels on. Distances come from the four steps.

## Shapes
Controls have small corners, cards larger ones.

## Components
We use no outside library. Buttons, cards and fields are our own.

## Do's and Don'ts
- Do name every control in words.
- Don't move anything for a reader who asked for less motion.
