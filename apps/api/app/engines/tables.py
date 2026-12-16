from pathlib import Path

from app.engines.pdf_convert import _plumber, clean
from app.engines.pdf_layout import read_tables

MAX_PAGES = 50
MAX_TABLES = 100
MAX_CELLS = 50_000


def extract_tables(source: Path, first: int, last: int, text_strategy: bool) -> dict:
    """Tables on pages first..last, as rows of text. Stops at the table and cell limits and says so."""
    tables: list[dict] = []
    cells = 0
    capped = False
    with _plumber().open(str(source)) as pdf:
        for number in range(first, last + 1):
            page = pdf.pages[number - 1]
            for position, (_, rows) in enumerate(read_tables(page, text_strategy), start=1):
                width = max(len(row) for row in rows)
                grid = [[clean(cell) for cell in row] + [""] * (width - len(row)) for row in rows]
                if len(tables) >= MAX_TABLES or cells + width * len(grid) > MAX_CELLS:
                    capped = True
                    break
                cells += width * len(grid)
                tables.append({"page": number, "index": position, "rows": len(grid), "columns": width, "cells": grid})
            flush = getattr(page, "flush_cache", None)
            if callable(flush):
                flush()
            if capped:
                break
    return {"tables": tables, "capped": capped}