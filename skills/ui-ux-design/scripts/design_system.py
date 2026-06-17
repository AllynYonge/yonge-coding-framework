#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Design System Generator - Aggregates search results and applies reasoning
to generate comprehensive design system recommendations.

Usage:
    from design_system import generate_design_system
    result = generate_design_system("SaaS dashboard", "My Project")
    
    # With persistence (Master + Overrides pattern)
    result = generate_design_system("SaaS dashboard", "My Project", persist=True)
    result = generate_design_system("SaaS dashboard", "My Project", persist=True, page="dashboard")
"""

import csv
import json
import os
from datetime import datetime
from pathlib import Path
from core import search, DATA_DIR
from tailwind_config_gen import format_tailwind_tokens_css


# ============ CONFIGURATION ============
REASONING_FILE = "ui-reasoning.csv"

SEARCH_CONFIG = {
    "product": {"max_results": 1},
    "style": {"max_results": 3},
    "color": {"max_results": 2},
    "landing": {"max_results": 2},
    "typography": {"max_results": 2}
}


# ============ DESIGN SYSTEM GENERATOR ============
class DesignSystemGenerator:
    """Generates design system recommendations from aggregated searches."""

    def __init__(self):
        self.reasoning_data = self._load_reasoning()

    def _load_reasoning(self) -> list:
        """Load reasoning rules from CSV."""
        filepath = DATA_DIR / REASONING_FILE
        if not filepath.exists():
            return []
        with open(filepath, 'r', encoding='utf-8') as f:
            return list(csv.DictReader(f))

    def _multi_domain_search(self, query: str, style_priority: list = None) -> dict:
        """Execute searches across multiple domains."""
        results = {}
        for domain, config in SEARCH_CONFIG.items():
            if domain == "style" and style_priority:
                # For style, also search with priority keywords
                priority_query = " ".join(style_priority[:2]) if style_priority else query
                combined_query = f"{query} {priority_query}"
                results[domain] = search(combined_query, domain, config["max_results"])
            else:
                results[domain] = search(query, domain, config["max_results"])
        return results

    def _find_reasoning_rule(self, category: str) -> dict:
        """Find matching reasoning rule for a category."""
        category_lower = category.lower()

        # Try exact match first
        for rule in self.reasoning_data:
            if rule.get("UI_Category", "").lower() == category_lower:
                return rule

        # Try partial match
        for rule in self.reasoning_data:
            ui_cat = rule.get("UI_Category", "").lower()
            if ui_cat in category_lower or category_lower in ui_cat:
                return rule

        # Try keyword match
        for rule in self.reasoning_data:
            ui_cat = rule.get("UI_Category", "").lower()
            keywords = ui_cat.replace("/", " ").replace("-", " ").split()
            if any(kw in category_lower for kw in keywords):
                return rule

        return {}

    def _apply_reasoning(self, category: str, search_results: dict) -> dict:
        """Apply reasoning rules to search results."""
        rule = self._find_reasoning_rule(category)

        if not rule:
            return {
                "pattern": "Hero + Features + CTA",
                "style_priority": ["Minimalism", "Flat Design"],
                "color_mood": "Professional",
                "typography_mood": "Clean",
                "key_effects": "Subtle hover transitions",
                "anti_patterns": "",
                "decision_rules": {},
                "severity": "MEDIUM"
            }

        # Parse decision rules JSON
        decision_rules = {}
        try:
            decision_rules = json.loads(rule.get("Decision_Rules", "{}"))
        except json.JSONDecodeError:
            pass

        return {
            "pattern": rule.get("Recommended_Pattern", ""),
            "style_priority": [s.strip() for s in rule.get("Style_Priority", "").split("+")],
            "color_mood": rule.get("Color_Mood", ""),
            "typography_mood": rule.get("Typography_Mood", ""),
            "key_effects": rule.get("Key_Effects", ""),
            "anti_patterns": rule.get("Anti_Patterns", ""),
            "decision_rules": decision_rules,
            "severity": rule.get("Severity", "MEDIUM")
        }

    def _select_best_match(self, results: list, priority_keywords: list) -> dict:
        """Select best matching result based on priority keywords."""
        if not results:
            return {}

        if not priority_keywords:
            return results[0]

        # First: try exact style name match
        for priority in priority_keywords:
            priority_lower = priority.lower().strip()
            for result in results:
                style_name = result.get("Style Category", "").lower()
                if priority_lower in style_name or style_name in priority_lower:
                    return result

        # Second: score by keyword match in all fields
        scored = []
        for result in results:
            result_str = str(result).lower()
            score = 0
            for kw in priority_keywords:
                kw_lower = kw.lower().strip()
                # Higher score for style name match
                if kw_lower in result.get("Style Category", "").lower():
                    score += 10
                # Lower score for keyword field match
                elif kw_lower in result.get("Keywords", "").lower():
                    score += 3
                # Even lower for other field matches
                elif kw_lower in result_str:
                    score += 1
            scored.append((score, result))

        scored.sort(key=lambda x: x[0], reverse=True)
        return scored[0][1] if scored and scored[0][0] > 0 else results[0]

    def _extract_results(self, search_result: dict) -> list:
        """Extract results list from search result dict."""
        return search_result.get("results", [])

    def generate(self, query: str, project_name: str = None) -> dict:
        """Generate complete design system recommendation."""
        # Step 1: First search product to get category
        product_result = search(query, "product", 1)
        product_results = product_result.get("results", [])
        category = "General"
        if product_results:
            category = product_results[0].get("Product Type", "General")

        # Step 2: Get reasoning rules for this category
        reasoning = self._apply_reasoning(category, {})
        style_priority = reasoning.get("style_priority", [])

        # Step 3: Multi-domain search with style priority hints
        search_results = self._multi_domain_search(query, style_priority)
        search_results["product"] = product_result  # Reuse product search

        # Step 4: Select best matches from each domain using priority
        style_results = self._extract_results(search_results.get("style", {}))
        color_results = self._extract_results(search_results.get("color", {}))
        typography_results = self._extract_results(search_results.get("typography", {}))
        landing_results = self._extract_results(search_results.get("landing", {}))

        best_style = self._select_best_match(style_results, reasoning.get("style_priority", []))
        best_color = color_results[0] if color_results else {}
        best_typography = typography_results[0] if typography_results else {}
        best_landing = landing_results[0] if landing_results else {}

        # Step 5: Build final recommendation
        # Combine effects from both reasoning and style search
        style_effects = best_style.get("Effects & Animation", "")
        reasoning_effects = reasoning.get("key_effects", "")
        combined_effects = style_effects if style_effects else reasoning_effects

        return {
            "project_name": project_name or query.upper(),
            "category": category,
            "pattern": {
                "name": best_landing.get("Pattern Name", reasoning.get("pattern", "Hero + Features + CTA")),
                "sections": best_landing.get("Section Order", "Hero > Features > CTA"),
                "cta_placement": best_landing.get("Primary CTA Placement", "Above fold"),
                "color_strategy": best_landing.get("Color Strategy", ""),
                "conversion": best_landing.get("Conversion Optimization", "")
            },
            "style": {
                "name": best_style.get("Style Category", "Minimalism"),
                "type": best_style.get("Type", "General"),
                "effects": style_effects,
                "keywords": best_style.get("Keywords", ""),
                "best_for": best_style.get("Best For", ""),
                "performance": best_style.get("Performance", ""),
                "accessibility": best_style.get("Accessibility", ""),
                "light_mode": best_style.get("Light Mode ✓", ""),
                "dark_mode": best_style.get("Dark Mode ✓", ""),
            },
            "colors": {
                "primary": best_color.get("Primary", "#2563EB"),
                "on_primary": best_color.get("On Primary", ""),
                "secondary": best_color.get("Secondary", "#3B82F6"),
                "on_secondary": best_color.get("On Secondary", ""),
                "accent": best_color.get("Accent", "#F97316"),
                "on_accent": best_color.get("On Accent", ""),
                "background": best_color.get("Background", "#F8FAFC"),
                "foreground": best_color.get("Foreground", "#1E293B"),
                "card": best_color.get("Card", ""),
                "card_foreground": best_color.get("Card Foreground", ""),
                "muted": best_color.get("Muted", ""),
                "muted_foreground": best_color.get("Muted Foreground", ""),
                "border": best_color.get("Border", ""),
                "destructive": best_color.get("Destructive", ""),
                "on_destructive": best_color.get("On Destructive", ""),
                "ring": best_color.get("Ring", ""),
                "notes": best_color.get("Notes", ""),
                # Keep legacy keys for backward compat in MASTER.md
                "cta": best_color.get("Accent", "#F97316"),
                "text": best_color.get("Foreground", "#1E293B"),
            },
            "typography": {
                "heading": best_typography.get("Heading Font", "Inter"),
                "body": best_typography.get("Body Font", "Inter"),
                "mood": best_typography.get("Mood/Style Keywords", reasoning.get("typography_mood", "")),
                "best_for": best_typography.get("Best For", ""),
                "google_fonts_url": best_typography.get("Google Fonts URL", ""),
                "css_import": best_typography.get("CSS Import", "")
            },
            "key_effects": combined_effects,
            "anti_patterns": reasoning.get("anti_patterns", ""),
            "decision_rules": reasoning.get("decision_rules", {}),
            "severity": reasoning.get("severity", "MEDIUM")
        }


# ============ OUTPUT FORMATTERS ============
BOX_WIDTH = 90  # Wider box for more content


def hex_to_ansi(hex_color: str) -> str:
    """Convert hex color to ANSI True Color swatch (██) with fallback."""
    if not hex_color or not hex_color.startswith('#'):
        return ""
    colorterm = os.environ.get('COLORTERM', '')
    if colorterm not in ('truecolor', '24bit'):
        return ""
    hex_color = hex_color.lstrip('#')
    if len(hex_color) != 6:
        return ""
    r, g, b = int(hex_color[0:2], 16), int(hex_color[2:4], 16), int(hex_color[4:6], 16)
    return f"\033[38;2;{r};{g};{b}m██\033[0m "


def ansi_ljust(s: str, width: int) -> str:
    """Like str.ljust but accounts for zero-width ANSI escape sequences."""
    import re
    visible_len = len(re.sub(r'\033\[[0-9;]*m', '', s))
    pad = width - visible_len
    return s + (" " * max(0, pad))


def section_header(name: str, width: int) -> str:
    """Create a Unicode section separator: ├─── NAME ───...┤"""
    label = f"─── {name} "
    fill = "─" * (width - len(label) - 1)
    return f"├{label}{fill}┤"


def format_ascii_box(design_system: dict) -> str:
    """Format design system as Unicode box with ANSI color swatches."""
    project = design_system.get("project_name", "PROJECT")
    pattern = design_system.get("pattern", {})
    style = design_system.get("style", {})
    colors = design_system.get("colors", {})
    typography = design_system.get("typography", {})
    effects = design_system.get("key_effects", "")
    anti_patterns = design_system.get("anti_patterns", "")

    def wrap_text(text: str, prefix: str, width: int) -> list:
        """Wrap long text into multiple lines."""
        if not text:
            return []
        words = text.split()
        lines = []
        current_line = prefix
        for word in words:
            if len(current_line) + len(word) + 1 <= width - 2:
                current_line += (" " if current_line != prefix else "") + word
            else:
                if current_line != prefix:
                    lines.append(current_line)
                current_line = prefix + word
        if current_line != prefix:
            lines.append(current_line)
        return lines

    # Build sections from pattern
    sections = pattern.get("sections", "").split(">")
    sections = [s.strip() for s in sections if s.strip()]

    # Build output lines
    lines = []
    w = BOX_WIDTH - 1

    # Header with double-line box
    lines.append("╔" + "═" * w + "╗")
    lines.append(ansi_ljust(f"║  TARGET: {project} - RECOMMENDED DESIGN SYSTEM", BOX_WIDTH) + "║")
    lines.append("╚" + "═" * w + "╝")
    lines.append("┌" + "─" * w + "┐")

    # Pattern section
    lines.append(section_header("PATTERN", BOX_WIDTH + 1))
    lines.append(f"│  Name: {pattern.get('name', '')}".ljust(BOX_WIDTH) + "│")
    if pattern.get('conversion'):
        lines.append(f"│     Conversion: {pattern.get('conversion', '')}".ljust(BOX_WIDTH) + "│")
    if pattern.get('cta_placement'):
        lines.append(f"│     CTA: {pattern.get('cta_placement', '')}".ljust(BOX_WIDTH) + "│")
    lines.append("│     Sections:".ljust(BOX_WIDTH) + "│")
    for i, section in enumerate(sections, 1):
        lines.append(f"│       {i}. {section}".ljust(BOX_WIDTH) + "│")

    # Style section
    lines.append(section_header("STYLE", BOX_WIDTH + 1))
    lines.append(f"│  Name: {style.get('name', '')}".ljust(BOX_WIDTH) + "│")
    light = style.get("light_mode", "")
    dark = style.get("dark_mode", "")
    if light or dark:
        lines.append(f"│     Mode Support: Light {light}  Dark {dark}".ljust(BOX_WIDTH) + "│")
    if style.get("keywords"):
        for line in wrap_text(f"Keywords: {style.get('keywords', '')}", "│     ", BOX_WIDTH):
            lines.append(line.ljust(BOX_WIDTH) + "│")
    if style.get("best_for"):
        for line in wrap_text(f"Best For: {style.get('best_for', '')}", "│     ", BOX_WIDTH):
            lines.append(line.ljust(BOX_WIDTH) + "│")
    if style.get("performance") or style.get("accessibility"):
        perf_a11y = f"Performance: {style.get('performance', '')} | Accessibility: {style.get('accessibility', '')}"
        lines.append(f"│     {perf_a11y}".ljust(BOX_WIDTH) + "│")

    # Colors section (extended palette with ANSI swatches)
    lines.append(section_header("COLORS", BOX_WIDTH + 1))
    color_entries = [
        ("Primary",      "primary",      "--color-primary"),
        ("On Primary",   "on_primary",   "--color-on-primary"),
        ("Secondary",    "secondary",    "--color-secondary"),
        ("Accent/CTA",   "accent",       "--color-accent"),
        ("Background",   "background",   "--color-background"),
        ("Foreground",   "foreground",   "--color-foreground"),
        ("Muted",        "muted",        "--color-muted"),
        ("Border",       "border",       "--color-border"),
        ("Destructive",  "destructive",  "--color-destructive"),
        ("Ring",         "ring",         "--color-ring"),
    ]
    for label, key, css_var in color_entries:
        hex_val = colors.get(key, "")
        if not hex_val:
            continue
        swatch = hex_to_ansi(hex_val)
        content = f"│     {swatch}{label + ':':14s} {hex_val:10s} ({css_var})"
        lines.append(ansi_ljust(content, BOX_WIDTH) + "│")
    if colors.get("notes"):
        for line in wrap_text(f"Notes: {colors.get('notes', '')}", "│     ", BOX_WIDTH):
            lines.append(line.ljust(BOX_WIDTH) + "│")

    # Typography section
    lines.append(section_header("TYPOGRAPHY", BOX_WIDTH + 1))
    lines.append(f"│  {typography.get('heading', '')} / {typography.get('body', '')}".ljust(BOX_WIDTH) + "│")
    if typography.get("mood"):
        for line in wrap_text(f"Mood: {typography.get('mood', '')}", "│     ", BOX_WIDTH):
            lines.append(line.ljust(BOX_WIDTH) + "│")
    if typography.get("best_for"):
        for line in wrap_text(f"Best For: {typography.get('best_for', '')}", "│     ", BOX_WIDTH):
            lines.append(line.ljust(BOX_WIDTH) + "│")
    if typography.get("google_fonts_url"):
        lines.append(f"│     Google Fonts: {typography.get('google_fonts_url', '')}".ljust(BOX_WIDTH) + "│")
    if typography.get("css_import"):
        lines.append(f"│     CSS Import: {typography.get('css_import', '')[:70]}...".ljust(BOX_WIDTH) + "│")

    # Key Effects section
    if effects:
        lines.append(section_header("KEY EFFECTS", BOX_WIDTH + 1))
        for line in wrap_text(effects, "│     ", BOX_WIDTH):
            lines.append(line.ljust(BOX_WIDTH) + "│")

    # Anti-patterns section
    if anti_patterns:
        lines.append(section_header("AVOID", BOX_WIDTH + 1))
        for line in wrap_text(anti_patterns, "│     ", BOX_WIDTH):
            lines.append(line.ljust(BOX_WIDTH) + "│")

    # Pre-Delivery Checklist section
    lines.append(section_header("PRE-DELIVERY CHECKLIST", BOX_WIDTH + 1))
    checklist_items = [
        "[ ] No emojis as icons (use SVG: Heroicons/Lucide)",
        "[ ] cursor-pointer on all clickable elements",
        "[ ] Hover states with smooth transitions (150-300ms)",
        "[ ] Light mode: text contrast 4.5:1 minimum",
        "[ ] Focus states visible for keyboard nav",
        "[ ] prefers-reduced-motion respected",
        "[ ] Responsive: 375px, 768px, 1024px, 1440px"
    ]
    for item in checklist_items:
        lines.append(f"│     {item}".ljust(BOX_WIDTH) + "│")

    lines.append("└" + "─" * w + "┘")

    return "\n".join(lines)


def format_markdown(design_system: dict) -> str:
    """Format design system as markdown."""
    project = design_system.get("project_name", "PROJECT")
    pattern = design_system.get("pattern", {})
    style = design_system.get("style", {})
    colors = design_system.get("colors", {})
    typography = design_system.get("typography", {})
    effects = design_system.get("key_effects", "")
    anti_patterns = design_system.get("anti_patterns", "")

    lines = []
    lines.append(f"## Design System: {project}")
    lines.append("")

    # Pattern section
    lines.append("### Pattern")
    lines.append(f"- **Name:** {pattern.get('name', '')}")
    if pattern.get('conversion'):
        lines.append(f"- **Conversion Focus:** {pattern.get('conversion', '')}")
    if pattern.get('cta_placement'):
        lines.append(f"- **CTA Placement:** {pattern.get('cta_placement', '')}")
    if pattern.get('color_strategy'):
        lines.append(f"- **Color Strategy:** {pattern.get('color_strategy', '')}")
    lines.append(f"- **Sections:** {pattern.get('sections', '')}")
    lines.append("")

    # Style section
    lines.append("### Style")
    lines.append(f"- **Name:** {style.get('name', '')}")
    light = style.get("light_mode", "")
    dark = style.get("dark_mode", "")
    if light or dark:
        lines.append(f"- **Mode Support:** Light {light} | Dark {dark}")
    if style.get('keywords'):
        lines.append(f"- **Keywords:** {style.get('keywords', '')}")
    if style.get('best_for'):
        lines.append(f"- **Best For:** {style.get('best_for', '')}")
    if style.get('performance') or style.get('accessibility'):
        lines.append(f"- **Performance:** {style.get('performance', '')} | **Accessibility:** {style.get('accessibility', '')}")
    lines.append("")

    # Colors section (extended palette)
    lines.append("### Colors")
    lines.append("| Role | Hex | CSS Variable |")
    lines.append("|------|-----|--------------|")
    md_color_entries = [
        ("Primary",      "primary",      "--color-primary"),
        ("On Primary",   "on_primary",   "--color-on-primary"),
        ("Secondary",    "secondary",    "--color-secondary"),
        ("Accent/CTA",   "accent",       "--color-accent"),
        ("Background",   "background",   "--color-background"),
        ("Foreground",   "foreground",   "--color-foreground"),
        ("Muted",        "muted",        "--color-muted"),
        ("Border",       "border",       "--color-border"),
        ("Destructive",  "destructive",  "--color-destructive"),
        ("Ring",         "ring",         "--color-ring"),
    ]
    for label, key, css_var in md_color_entries:
        hex_val = colors.get(key, "")
        if hex_val:
            lines.append(f"| {label} | `{hex_val}` | `{css_var}` |")
    if colors.get("notes"):
        lines.append(f"\n*Notes: {colors.get('notes', '')}*")
    lines.append("")

    # Typography section
    lines.append("### Typography")
    lines.append(f"- **Heading:** {typography.get('heading', '')}")
    lines.append(f"- **Body:** {typography.get('body', '')}")
    if typography.get("mood"):
        lines.append(f"- **Mood:** {typography.get('mood', '')}")
    if typography.get("best_for"):
        lines.append(f"- **Best For:** {typography.get('best_for', '')}")
    if typography.get("google_fonts_url"):
        lines.append(f"- **Google Fonts:** {typography.get('google_fonts_url', '')}")
    if typography.get("css_import"):
        lines.append(f"- **CSS Import:**")
        lines.append(f"```css")
        lines.append(f"{typography.get('css_import', '')}")
        lines.append(f"```")
    lines.append("")

    # Key Effects section
    if effects:
        lines.append("### Key Effects")
        lines.append(f"{effects}")
        lines.append("")

    # Anti-patterns section
    if anti_patterns:
        lines.append("### Avoid (Anti-patterns)")
        newline_bullet = '\n- '
        lines.append(f"- {anti_patterns.replace(' + ', newline_bullet)}")
        lines.append("")

    # Pre-Delivery Checklist section
    lines.append("### Pre-Delivery Checklist")
    lines.append("- [ ] No emojis as icons (use SVG: Heroicons/Lucide)")
    lines.append("- [ ] cursor-pointer on all clickable elements")
    lines.append("- [ ] Hover states with smooth transitions (150-300ms)")
    lines.append("- [ ] Light mode: text contrast 4.5:1 minimum")
    lines.append("- [ ] Focus states visible for keyboard nav")
    lines.append("- [ ] prefers-reduced-motion respected")
    lines.append("- [ ] Responsive: 375px, 768px, 1024px, 1440px")
    lines.append("")

    return "\n".join(lines)


# ============ MAIN ENTRY POINT ============
def generate_design_system(query: str, project_name: str = None, output_format: str = "ascii",
                           persist: bool = False, page: str = None, output_dir: str = None,
                           preview: str = None) -> str:
    """
    Main entry point for design system generation.

    Args:
        query: Search query (e.g., "SaaS dashboard", "e-commerce luxury")
        project_name: Optional project name for output header
        output_format: "ascii" (default) or "markdown"
        persist: If True, save design system to design-system/ folder
        page: Optional page name for page-specific override file
        output_dir: Optional output directory (defaults to current working directory)
        preview: Optional preview workflow: tailwind or html

    Returns:
        Formatted design system string
    """
    generator = DesignSystemGenerator()
    design_system = generator.generate(query, project_name)
    
    # Persist to files if requested
    if persist:
        persist_design_system(design_system, page, output_dir, query, preview)

    if output_format == "markdown":
        return format_markdown(design_system)
    return format_ascii_box(design_system)



# ============ PERSISTENCE FUNCTIONS ============
def persist_design_system(design_system: dict, page: str = None, output_dir: str = None,
                          page_query: str = None, preview: str = None) -> dict:
    base_dir = Path(output_dir) if output_dir else Path.cwd()

    project_name = design_system.get("project_name", "default")
    project_slug = _slugify(project_name)

    design_system_dir = base_dir / "design-system" / project_slug

    created_files = []
    design_system_dir.mkdir(parents=True, exist_ok=True)

    master_content = format_master_md(design_system, preview)

    master_file = design_system_dir / "MASTER.md"
    with open(master_file, 'w', encoding='utf-8') as f:
        f.write(master_content)
    created_files.append(str(master_file))

    if preview == "tailwind":
        tailwind_file = design_system_dir / "tailwind.css"
        with open(tailwind_file, 'w', encoding='utf-8') as f:
            f.write(format_tailwind_tokens_css(design_system))
        created_files.append(str(tailwind_file))

    if page:
        pages_dir = design_system_dir / "pages"
        pages_dir.mkdir(parents=True, exist_ok=True)
        page_file = pages_dir / f"{_slugify(page)}.md"
        page_content = format_page_override_md(design_system, page, page_query)
        with open(page_file, 'w', encoding='utf-8') as f:
            f.write(page_content)
        created_files.append(str(page_file))

    return {
        "status": "success",
        "design_system_dir": str(design_system_dir),
        "created_files": created_files,
        "preview_pending": True,
        "preview": preview
    }


def _slugify(value: str) -> str:
    value = _text(value, "default").lower()
    chars = []
    previous_dash = False
    for ch in value:
        if ch.isalnum():
            chars.append(ch)
            previous_dash = False
        elif not previous_dash:
            chars.append('-')
            previous_dash = True
    return ''.join(chars).strip('-') or "default"


def _text(value, default: str = "") -> str:
    if value is None:
        return default
    value = str(value).strip()
    return value if value else default


def _split_items(value: str) -> list:
    if not value:
        return []
    normalized = str(value).replace(";", "+")
    return [item.strip(" .") for item in normalized.split("+") if item.strip(" .")]


def _split_sections(value: str) -> list:
    if not value:
        return []
    normalized = str(value).replace(",", ">")
    return [item.strip() for item in normalized.split(">") if item.strip()]


def _preview_files(preview: str) -> tuple:
    if preview == "html":
        return ("preview.html", "preview-dark.html")
    if preview == "tailwind":
        return ("preview-tailwind.html", "preview-dark-tailwind.html")
    return (None, None)


def _color_entries(colors: dict) -> list:
    entries = [
        ("Primary", "primary", "--color-primary", "Brand anchor, primary action, active state"),
        ("On Primary", "on_primary", "--color-on-primary", "Text or icon on primary surfaces"),
        ("Secondary", "secondary", "--color-secondary", "Secondary action, secondary emphasis"),
        ("On Secondary", "on_secondary", "--color-on-secondary", "Text or icon on secondary surfaces"),
        ("Accent/CTA", "accent", "--color-accent", "Conversion CTA, highlight, key moment"),
        ("On Accent", "on_accent", "--color-on-accent", "Text or icon on accent surfaces"),
        ("Background", "background", "--color-background", "Page canvas and global background"),
        ("Foreground", "foreground", "--color-foreground", "Primary text"),
        ("Card", "card", "--color-card", "Cards, panels, elevated surfaces"),
        ("Card Foreground", "card_foreground", "--color-card-foreground", "Text on card surfaces"),
        ("Muted", "muted", "--color-muted", "Subtle surface, secondary background"),
        ("Muted Foreground", "muted_foreground", "--color-muted-foreground", "Secondary text, helper text"),
        ("Border", "border", "--color-border", "Dividers, card borders, input borders"),
        ("Destructive", "destructive", "--color-destructive", "Danger, error, destructive action"),
        ("On Destructive", "on_destructive", "--color-on-destructive", "Text or icon on destructive surfaces"),
        ("Ring", "ring", "--color-ring", "Focus ring and active outline"),
    ]
    return [(label, _text(colors.get(key)), token, role) for label, key, token, role in entries if _text(colors.get(key))]


def _markdown_color_table(entries: list) -> list:
    lines = ["| Role | Value | CSS Variable | Usage |", "|------|-------|--------------|-------|"]
    for label, value, token, role in entries:
        lines.append(f"| {label} | `{value}` | `{token}` | {role} |")
    return lines


def _css_var_block(colors: dict) -> list:
    entries = _color_entries(colors)
    lines = ["```css", ":root {"]
    for _, value, token, _ in entries:
        lines.append(f"  {token}: {value};")
    lines.extend([
        "  --space-xs: 4px;",
        "  --space-sm: 8px;",
        "  --space-md: 16px;",
        "  --space-lg: 24px;",
        "  --space-xl: 32px;",
        "  --space-2xl: 48px;",
        "  --space-3xl: 64px;",
        "  --radius-sm: 6px;",
        "  --radius-md: 8px;",
        "  --radius-lg: 12px;",
        "  --shadow-sm: 0 1px 2px rgba(0,0,0,0.05);",
        "  --shadow-md: 0 8px 24px rgba(15,23,42,0.10);",
        "  --shadow-lg: 0 18px 48px rgba(15,23,42,0.16);",
        "}",
        "```",
    ])
    return lines


def format_master_md(design_system: dict, preview: str = None) -> str:
    project = design_system.get("project_name", "PROJECT")
    category = design_system.get("category", "General")
    pattern = design_system.get("pattern", {})
    style = design_system.get("style", {})
    colors = design_system.get("colors", {})
    typography = design_system.get("typography", {})
    effects = _text(design_system.get("key_effects"))
    anti_patterns = _text(design_system.get("anti_patterns"))

    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    style_name = _text(style.get("name"), "Minimalism")
    heading_font = _text(typography.get("heading"), "Inter")
    body_font = _text(typography.get("body"), "Inter")
    primary = _text(colors.get("primary"), "#2563EB")
    accent = _text(colors.get("accent"), "#F97316")
    background = _text(colors.get("background"), "#FFFFFF")
    foreground = _text(colors.get("foreground"), "#0F172A")
    border = _text(colors.get("border"), "#E2E8F0")
    muted = _text(colors.get("muted"), "#F1F5F9")
    sections = _split_sections(pattern.get("sections"))
    anti_items = _split_items(anti_patterns)
    light_preview, dark_preview = _preview_files(preview)

    lines = []
    lines.append(f"# Design System Inspiration of {project}")
    lines.append("")
    lines.append("> **LOGIC:** When building a specific page, first check `design-system/<project>/pages/[page-name].md`.")
    lines.append("> If that file exists, its rules override this master file. If not, strictly follow this document.")
    lines.append("")
    lines.append(f"**Project:** {project}")
    lines.append(f"**Generated:** {timestamp}")
    lines.append(f"**Category:** {category}")
    if light_preview and dark_preview:
        lines.append(f"**Preview:** `{light_preview}` and `{dark_preview}`")
    lines.append("")
    lines.append("---")
    lines.append("")

    lines.append("## 1. Visual Theme & Atmosphere")
    lines.append("")
    lines.append(
        f"{project} should feel like a {style_name} {category} experience: {_text(style.get('best_for'), 'focused product work')}. "
        f"The visual center of gravity is {primary} as the brand anchor, {accent} as the conversion accent, "
        f"and a {background} canvas with {foreground} text."
    )
    lines.append("")
    if typography.get("mood"):
        lines.append(f"Typography should communicate: {typography.get('mood')}.")
        lines.append("")
    if effects:
        lines.append(f"Motion and effects should stay aligned with: {effects}.")
        lines.append("")
    lines.append("**Key Characteristics:**")
    lines.append(f"- {style_name} visual language with {_text(style.get('keywords'), 'clear hierarchy, consistent rhythm, and intentional restraint')}")
    lines.append(f"- Primary color `{primary}` reserved for brand recognition and primary interaction")
    lines.append(f"- Accent color `{accent}` reserved for CTAs, conversion moments, and high-signal highlights")
    lines.append(f"- Heading font `{heading_font}` paired with body font `{body_font}`")
    lines.append(f"- Layout pattern: {_text(pattern.get('name'), 'Hero + Features + CTA')}")
    lines.append("- Components must feel like one system: shared radius, shadow, focus, spacing, and motion rules")
    lines.append("")

    lines.append("## 2. Color Palette & Roles")
    lines.append("")
    lines.extend(_markdown_color_table(_color_entries(colors)))
    lines.append("")
    if colors.get("notes"):
        lines.append(f"**Color Notes:** {colors.get('notes')}")
        lines.append("")
    lines.append("### Token Export")
    lines.append("")
    lines.extend(_css_var_block(colors))
    lines.append("")

    lines.append("## 3. Typography Rules")
    lines.append("")
    lines.append("### Font Family")
    lines.append(f"- **Heading:** `{heading_font}`")
    lines.append(f"- **Body:** `{body_font}`")
    if typography.get("google_fonts_url"):
        lines.append(f"- **Google Fonts:** {typography.get('google_fonts_url')}")
    if typography.get("best_for"):
        lines.append(f"- **Best For:** {typography.get('best_for')}")
    lines.append("")
    if typography.get("css_import"):
        lines.append("### CSS Import")
        lines.append("```css")
        lines.append(typography.get("css_import", ""))
        lines.append("```")
        lines.append("")
    lines.append("### Hierarchy")
    lines.append("")
    lines.append("| Role | Font | Size | Weight | Line Height | Letter Spacing | Notes |")
    lines.append("|------|------|------|--------|-------------|----------------|-------|")
    lines.append(f"| Display Hero | {heading_font} | 48-64px | 600-700 | 1.0-1.1 | -0.04em | Landing hero and major campaign headline |")
    lines.append(f"| Page H1 | {heading_font} | 36-48px | 600-700 | 1.1 | -0.03em | Main page title |")
    lines.append(f"| Section H2 | {heading_font} | 28-36px | 600 | 1.15 | -0.02em | Feature and content sections |")
    lines.append(f"| Card Title | {heading_font} | 18-22px | 600 | 1.25 | -0.01em | Cards, panels, list headers |")
    lines.append(f"| Body Large | {body_font} | 18px | 400-500 | 1.55 | normal | Hero subtitle and important prose |")
    lines.append(f"| Body | {body_font} | 16px | 400 | 1.55 | normal | Default readable text |")
    lines.append(f"| Caption | {body_font} | 12-14px | 500 | 1.4 | 0.01em | Metadata, helper text, labels |")
    lines.append(f"| Button | {body_font} | 14-16px | 600 | 1.0 | normal | Primary and secondary actions |")
    lines.append("")
    lines.append("### Principles")
    lines.append(f"- Use `{heading_font}` for hierarchy and `{body_font}` for readability.")
    lines.append("- Keep headings tight, confident, and visually distinct from body copy.")
    lines.append("- Do not mix in extra display fonts unless a page override explicitly allows it.")
    lines.append("- Keep body copy at 16px minimum for product and marketing UI.")
    lines.append("")

    lines.append("## 4. Component Stylings")
    lines.append("")
    lines.append("### Buttons")
    lines.append(f"- **Primary:** background `{accent}`, text `{_text(colors.get('on_accent'), '#FFFFFF')}`, 10-12px vertical padding, 16-24px horizontal padding, radius `8px`, weight 600.")
    lines.append(f"- **Secondary:** transparent or `{muted}` surface, text `{primary}`, border `{border}`, same radius as primary.")
    lines.append("- **Hover:** keep motion subtle: opacity, color, or 1-2px lift; avoid layout-shifting scale.")
    lines.append(f"- **Focus:** visible ring using `{_text(colors.get('ring'), primary)}`; never remove focus outline without replacement.")
    lines.append("")
    lines.append("### Cards & Containers")
    lines.append(f"- Surface: `{_text(colors.get('card'), background)}` with text `{_text(colors.get('card_foreground'), foreground)}`.")
    lines.append("- Radius: 12px for standard cards, 16px for featured panels, 8px for compact controls.")
    lines.append("- Shadow: use the elevation scale below; cards should lift only on interactive hover.")
    lines.append("- Border: use tokenized border color; avoid ad-hoc gray borders.")
    lines.append("")
    lines.append("### Inputs & Forms")
    lines.append(f"- Background: `{_text(colors.get('card'), '#FFFFFF')}`; border `{border}`; text `{foreground}`.")
    lines.append("- Radius: 8px; height 40-48px; helper text below complex inputs.")
    lines.append("- Validation: show errors after blur or submit, not while the user is still typing.")
    lines.append(f"- Error state: use `{_text(colors.get('destructive'), '#DC2626')}` with text, icon, and message, not color alone.")
    lines.append("")
    lines.append("### Navigation")
    lines.append("- Keep primary navigation stable across pages.")
    lines.append("- Use one active indicator pattern across the product.")
    lines.append("- Keep destructive actions visually separated from normal navigation.")
    lines.append("")
    lines.append("### Modals & Overlays")
    lines.append("- Use backdrop dimming plus focus trapping.")
    lines.append("- Radius 16px, max-width around 500-640px for dialogs.")
    lines.append("- Destructive confirmations must explain consequence and offer cancel first.")
    lines.append("")

    lines.append("## 5. Layout Principles")
    lines.append("")
    lines.append("### Spacing System")
    lines.append("| Token | Value | Usage |")
    lines.append("|-------|-------|-------|")
    lines.append("| `--space-xs` | `4px` | Tight gaps, icon alignment |")
    lines.append("| `--space-sm` | `8px` | Inline spacing, compact controls |")
    lines.append("| `--space-md` | `16px` | Default component padding |")
    lines.append("| `--space-lg` | `24px` | Card padding, grouped controls |")
    lines.append("| `--space-xl` | `32px` | Section internals |")
    lines.append("| `--space-2xl` | `48px` | Section separation |")
    lines.append("| `--space-3xl` | `64px` | Hero and major page rhythm |")
    lines.append("")
    lines.append("### Grid & Container")
    lines.append("- Max content width: 1120-1280px unless the page is data-dense.")
    lines.append("- Use 12-column layout on desktop and single-column flow on mobile.")
    lines.append("- Keep primary CTA visible in hero and repeated after proof/value sections.")
    if sections:
        lines.append("- Recommended section order:")
        for i, section in enumerate(sections, 1):
            lines.append(f"  {i}. {section}")
    lines.append("")
    lines.append("### Whitespace Philosophy")
    lines.append("- Use whitespace to clarify hierarchy, not to create emptiness.")
    lines.append("- Dense areas need stronger grouping, dividers, and typography contrast.")
    lines.append("- Marketing pages can use larger vertical rhythm than application pages.")
    lines.append("")
    lines.append("### Border Radius Scale")
    lines.append("- Small: 6px for tags and compact controls")
    lines.append("- Standard: 8px for buttons and inputs")
    lines.append("- Card: 12px for cards and panels")
    lines.append("- Large: 16-24px for hero media, modals, and featured surfaces")
    lines.append("- Full: 9999px only for pills, avatars, and circular icon buttons")
    lines.append("")

    lines.append("## 6. Depth & Elevation")
    lines.append("")
    lines.append("| Level | Treatment | Use |")
    lines.append("|-------|-----------|-----|")
    lines.append("| Flat | No shadow | Page background, text-only content |")
    lines.append("| Subtle | `var(--shadow-sm)` | Inputs, small cards, separators |")
    lines.append("| Raised | `var(--shadow-md)` | Standard cards, dropdowns |")
    lines.append("| Floating | `var(--shadow-lg)` | Modals, popovers, featured cards |")
    lines.append("| Focus | `0 0 0 3px var(--color-ring)` | Keyboard focus and active selection |")
    lines.append("")
    lines.append("**Depth Philosophy:** Elevation must reinforce hierarchy. Do not use heavy shadows as decoration; pair depth with clear surface, border, and focus rules.")
    lines.append("")

    lines.append("## 7. Interaction & Motion")
    lines.append("")
    if effects:
        lines.append(f"- Primary motion language: {effects}")
    lines.append("- Default transition duration: 150-250ms for controls, 250-400ms for page-level reveals.")
    lines.append("- Use transform and opacity for performant animation.")
    lines.append("- Respect `prefers-reduced-motion`; provide non-motion equivalents.")
    lines.append("- Hover should confirm interactivity without changing layout geometry.")
    lines.append("")

    lines.append("## 8. Responsive Behavior")
    lines.append("")
    lines.append("### Breakpoints")
    lines.append("| Name | Width | Key Changes |")
    lines.append("|------|-------|-------------|")
    lines.append("| Mobile Small | <375px | Single column, compact spacing, no hidden horizontal overflow |")
    lines.append("| Mobile | 375-767px | Stacked sections, full-width buttons where useful |")
    lines.append("| Tablet | 768-1023px | Two-column grids, moderate padding |")
    lines.append("| Desktop | 1024-1439px | Full navigation, 2-3 column content grids |")
    lines.append("| Large Desktop | >=1440px | Max-width containers, generous section rhythm |")
    lines.append("")
    lines.append("### Touch Targets")
    lines.append("- Minimum target size: 44px by 44px for touch interactions.")
    lines.append("- Keep form controls readable at 16px to avoid mobile zoom.")
    lines.append("- Preserve focus and active states on touch and keyboard paths.")
    lines.append("")
    lines.append("### Collapsing Strategy")
    lines.append("- Navigation: full nav to compact menu, without changing core destinations.")
    lines.append("- Cards: 3 columns to 2 columns to 1 column.")
    lines.append("- Hero: reduce headline size before reducing content clarity.")
    lines.append("- Tables/data: use horizontal scroll or stacked cards with labels.")
    lines.append("")

    lines.append("## 9. Do's and Don'ts")
    lines.append("")
    lines.append("### Do")
    lines.append(f"- Use `{primary}` consistently as the brand interaction color.")
    lines.append(f"- Use `{accent}` sparingly for CTAs and conversion moments.")
    lines.append(f"- Keep typography anchored in `{heading_font}` and `{body_font}`.")
    lines.append("- Use the same radius, border, focus, and shadow rules across components.")
    lines.append("- Verify text contrast and keyboard navigation before delivery.")
    lines.append("")
    lines.append("### Don't")
    lines.append("- Do not add extra accent colors without a defined semantic role.")
    lines.append("- Do not use emojis as icons; use SVG icons from one consistent set.")
    lines.append("- Do not remove focus outlines without a visible replacement.")
    lines.append("- Do not create layout-shifting hover states.")
    lines.append("- Do not mix unrelated component styles from different visual systems.")
    for item in anti_items:
        lines.append(f"- Do not {item[0].lower() + item[1:] if item else item}.")
    lines.append("")

    lines.append("## 10. Agent Prompt Guide")
    lines.append("")
    lines.append("### Quick Color Reference")
    for label, value, _, role in _color_entries(colors):
        lines.append(f"- {label}: `{value}` - {role}")
    lines.append("")
    lines.append("### Example Component Prompts")
    lines.append(f"- \"Create a hero section for {project} using `{background}` as the canvas, `{foreground}` for headline text, `{primary}` for primary brand details, and `{accent}` for the main CTA. Use `{heading_font}` at 48px/700 for the headline and `{body_font}` at 18px/400 for supporting text.\"")
    lines.append(f"- \"Design a feature card with `{_text(colors.get('card'), background)}` surface, `{border}` border, 12px radius, subtle elevation, title in `{heading_font}`, and body copy in `{body_font}`.\"")
    lines.append(f"- \"Build a form section with tokenized inputs, visible `{_text(colors.get('ring'), primary)}` focus rings, helper text, and validation that uses `{_text(colors.get('destructive'), '#DC2626')}` for error states.\"")
    lines.append("")
    lines.append("### Iteration Guide")
    lines.append("1. Start with the color roles and typography rules before writing component code.")
    lines.append("2. Build the hero, card, input, button, and navigation primitives first.")
    lines.append("3. Apply responsive behavior at the component level, not as an afterthought.")
    if light_preview and dark_preview:
        lines.append(f"4. Compare the implementation against `{light_preview}` and `{dark_preview}`.")
    else:
        lines.append("4. Validate the implementation against this MASTER.md before delivery.")
    lines.append("5. Run the pre-delivery checklist before returning UI code.")
    lines.append("")

    lines.append("## 11. Pre-Delivery Checklist")
    lines.append("")
    lines.append("- [ ] No emojis used as icons; SVG icon set is consistent")
    lines.append("- [ ] CSS variables or design tokens used for color, radius, shadow, and spacing")
    lines.append("- [ ] All clickable elements show pointer cursor and visible focus")
    lines.append("- [ ] Hover states use smooth transitions without layout shift")
    lines.append("- [ ] Text contrast meets WCAG AA minimum")
    lines.append("- [ ] `prefers-reduced-motion` is respected")
    lines.append("- [ ] Responsive checks pass at 375px, 768px, 1024px, and 1440px")
    if light_preview and dark_preview:
        lines.append(f"- [ ] `{light_preview}` and `{dark_preview}` still represent the implementation")
    lines.append("")

    return "\n".join(lines)


def format_page_override_md(design_system: dict, page_name: str, page_query: str = None) -> str:
    project = design_system.get("project_name", "PROJECT")
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    page_title = page_name.replace("-", " ").replace("_", " ").title()
    page_overrides = _generate_intelligent_overrides(page_name, page_query, design_system)

    lines = []
    lines.append(f"# {page_title} Page Overrides")
    lines.append("")
    lines.append(f"> **PROJECT:** {project}")
    lines.append(f"> **Generated:** {timestamp}")
    lines.append(f"> **Page Type:** {page_overrides.get('page_type', 'General')}")
    lines.append("")
    lines.append("> **IMPORTANT:** Rules in this file override `MASTER.md`.")
    lines.append("> Only deviations from the master design system are documented here. For all other rules, refer to `MASTER.md`.")
    lines.append("")
    lines.append("---")
    lines.append("")
    lines.append("## Page-Specific Rules")
    lines.append("")

    lines.append("### Layout Overrides")
    lines.append("")
    layout = page_overrides.get("layout", {})
    if layout:
        for key, value in layout.items():
            lines.append(f"- **{key}:** {value}")
    else:
        lines.append("- No overrides - use master layout")
    lines.append("")

    lines.append("### Spacing Overrides")
    lines.append("")
    spacing = page_overrides.get("spacing", {})
    if spacing:
        for key, value in spacing.items():
            lines.append(f"- **{key}:** {value}")
    else:
        lines.append("- No overrides - use master spacing")
    lines.append("")

    lines.append("### Typography Overrides")
    lines.append("")
    typography = page_overrides.get("typography", {})
    if typography:
        for key, value in typography.items():
            lines.append(f"- **{key}:** {value}")
    else:
        lines.append("- No overrides - use master typography")
    lines.append("")

    lines.append("### Color Overrides")
    lines.append("")
    colors = page_overrides.get("colors", {})
    if colors:
        for key, value in colors.items():
            lines.append(f"- **{key}:** {value}")
    else:
        lines.append("- No overrides - use master colors")
    lines.append("")

    lines.append("### Component Overrides")
    lines.append("")
    components = page_overrides.get("components", [])
    if components:
        for comp in components:
            lines.append(f"- {comp}")
    else:
        lines.append("- No overrides - use master component specs")
    lines.append("")

    lines.append("---")
    lines.append("")
    lines.append("## Page-Specific Components")
    lines.append("")
    unique_components = page_overrides.get("unique_components", [])
    if unique_components:
        for comp in unique_components:
            lines.append(f"- {comp}")
    else:
        lines.append("- No unique components for this page")
    lines.append("")

    lines.append("---")
    lines.append("")
    lines.append("## Recommendations")
    lines.append("")
    recommendations = page_overrides.get("recommendations", [])
    if recommendations:
        for rec in recommendations:
            lines.append(f"- {rec}")
    lines.append("")

    return "\n".join(lines)


def _generate_intelligent_overrides(page_name: str, page_query: str, design_system: dict) -> dict:
    """
    Generate intelligent overrides based on page type using layered search.
    
    Uses the existing search infrastructure to find relevant style, UX, and layout
    data instead of hardcoded page types.
    """
    from core import search
    
    page_lower = page_name.lower()
    query_lower = (page_query or "").lower()
    combined_context = f"{page_lower} {query_lower}"
    
    # Search across multiple domains for page-specific guidance
    style_search = search(combined_context, "style", max_results=1)
    ux_search = search(combined_context, "ux", max_results=3)
    landing_search = search(combined_context, "landing", max_results=1)
    
    # Extract results from search response
    style_results = style_search.get("results", [])
    ux_results = ux_search.get("results", [])
    landing_results = landing_search.get("results", [])
    
    # Detect page type from search results or context
    page_type = _detect_page_type(combined_context, style_results)
    
    # Build overrides from search results
    layout = {}
    spacing = {}
    typography = {}
    colors = {}
    components = []
    unique_components = []
    recommendations = []
    
    # Extract style-based overrides
    if style_results:
        style = style_results[0]
        style_name = style.get("Style Category", "")
        keywords = style.get("Keywords", "")
        best_for = style.get("Best For", "")
        effects = style.get("Effects & Animation", "")
        
        # Infer layout from style keywords
        if any(kw in keywords.lower() for kw in ["data", "dense", "dashboard", "grid"]):
            layout["Max Width"] = "1400px or full-width"
            layout["Grid"] = "12-column grid for data flexibility"
            spacing["Content Density"] = "High — optimize for information display"
        elif any(kw in keywords.lower() for kw in ["minimal", "simple", "clean", "single"]):
            layout["Max Width"] = "800px (narrow, focused)"
            layout["Layout"] = "Single column, centered"
            spacing["Content Density"] = "Low — focus on clarity"
        else:
            layout["Max Width"] = "1200px (standard)"
            layout["Layout"] = "Full-width sections, centered content"
        
        if effects:
            recommendations.append(f"Effects: {effects}")
    
    # Extract UX guidelines as recommendations
    for ux in ux_results:
        category = ux.get("Category", "")
        do_text = ux.get("Do", "")
        dont_text = ux.get("Don't", "")
        if do_text:
            recommendations.append(f"{category}: {do_text}")
        if dont_text:
            components.append(f"Avoid: {dont_text}")
    
    # Extract landing pattern info for section structure
    if landing_results:
        landing = landing_results[0]
        sections = landing.get("Section Order", "")
        cta_placement = landing.get("Primary CTA Placement", "")
        color_strategy = landing.get("Color Strategy", "")
        
        if sections:
            layout["Sections"] = sections
        if cta_placement:
            recommendations.append(f"CTA Placement: {cta_placement}")
        if color_strategy:
            colors["Strategy"] = color_strategy
    
    # Add page-type specific defaults if no search results
    if not layout:
        layout["Max Width"] = "1200px"
        layout["Layout"] = "Responsive grid"
    
    if not recommendations:
        recommendations = [
            "Refer to MASTER.md for all design rules",
            "Add specific overrides as needed for this page"
        ]
    
    return {
        "page_type": page_type,
        "layout": layout,
        "spacing": spacing,
        "typography": typography,
        "colors": colors,
        "components": components,
        "unique_components": unique_components,
        "recommendations": recommendations
    }


def _detect_page_type(context: str, style_results: list) -> str:
    """Detect page type from context and search results."""
    context_lower = context.lower()
    
    # Check for common page type patterns
    page_patterns = [
        (["dashboard", "admin", "analytics", "data", "metrics", "stats", "monitor", "overview"], "Dashboard / Data View"),
        (["checkout", "payment", "cart", "purchase", "order", "billing"], "Checkout / Payment"),
        (["settings", "profile", "account", "preferences", "config"], "Settings / Profile"),
        (["landing", "marketing", "homepage", "hero", "home", "promo"], "Landing / Marketing"),
        (["login", "signin", "signup", "register", "auth", "password"], "Authentication"),
        (["pricing", "plans", "subscription", "tiers", "packages"], "Pricing / Plans"),
        (["blog", "article", "post", "news", "content", "story"], "Blog / Article"),
        (["product", "item", "detail", "pdp", "shop", "store"], "Product Detail"),
        (["search", "results", "browse", "filter", "catalog", "list"], "Search Results"),
        (["empty", "404", "error", "not found", "zero"], "Empty State"),
    ]
    
    for keywords, page_type in page_patterns:
        if any(kw in context_lower for kw in keywords):
            return page_type
    
    # Fallback: try to infer from style results
    if style_results:
        style_name = style_results[0].get("Style Category", "").lower()
        best_for = style_results[0].get("Best For", "").lower()
        
        if "dashboard" in best_for or "data" in best_for:
            return "Dashboard / Data View"
        elif "landing" in best_for or "marketing" in best_for:
            return "Landing / Marketing"
    
    return "General"


# ============ CLI SUPPORT ============
if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Generate Design System")
    parser.add_argument("query", help="Search query (e.g., 'SaaS dashboard')")
    parser.add_argument("--project-name", "-p", type=str, default=None, help="Project name")
    parser.add_argument("--format", "-f", choices=["ascii", "markdown"], default="ascii", help="Output format")

    args = parser.parse_args()

    result = generate_design_system(args.query, args.project_name, args.format)
    print(result)
