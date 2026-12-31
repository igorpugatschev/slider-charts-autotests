"""Узкий native Windows adapter: только явно принадлежащий тесту документ.

Нет глобальных kill/restart, поиска последнего окна или изменения лицензии.
GUI-вызовы разрешены лишь при свободном согласованном слоте.
"""
from __future__ import annotations

import gc
from datetime import datetime
import os
from pathlib import Path
import time


class NativePreconditionError(RuntimeError):
    """Ошибка окружения/ownership, не продуктовый FAIL."""


def application_hwnd(app) -> int:
    """Читает property или zero-argument method, не обходя PID ownership.

    Dynamic pywin32 dispatch может представить Office HWND как метод.
    Непригодное значение — ошибка адаптера, до каких-либо GUI-действий.
    """
    try:
        value = app.Hwnd
        if callable(value):
            value = value()
    except Exception as error:
        raise NativePreconditionError("Не удалось прочитать Office HWND") from error
    if type(value) is not int or value == 0 or value < -(1 << 31) or value >= (1 << 64):
        raise NativePreconditionError("Office HWND должен быть ненулевым целым дескриптором")
    # Office LONG может вернуть signed32 HWND; восстанавливаем unsigned bits.
    return value & 0xFFFFFFFF if value < 0 else value


class NativeOffice:
    def __init__(self, host: str, pid: int, document: Path, chart_id: str, process_started_utc: str):
        if os.name != "nt" or host not in ("excel", "powerpoint") or type(pid) is not int or pid <= 0 or not chart_id:
            raise NativePreconditionError("Нужны host, точный PID, документ и chart ID")
        self.host, self.pid, self.document, self.chart_id = host, pid, document.resolve(), chart_id
        import win32com.client
        import win32process
        import win32api
        from pywinauto import Application
        expected = datetime.fromisoformat(process_started_utc.replace("Z", "+00:00"))
        if expected.tzinfo is None:
            raise NativePreconditionError("Время запуска должно содержать timezone")
        handle = win32api.OpenProcess(0x1000, False, pid)
        try:
            started = win32process.GetProcessTimes(handle)["CreationTime"]
            if abs(started.timestamp() - expected.timestamp()) > .001:
                raise NativePreconditionError("PID был заменён другим процессом")
        finally:
            handle.Close()
        self.app = win32com.client.GetActiveObject("Excel.Application" if host == "excel" else "PowerPoint.Application")
        if win32process.GetWindowThreadProcessId(application_hwnd(self.app))[1] != pid:
            raise NativePreconditionError("ROT относится к другому Office process")
        books = self.app.Workbooks if host == "excel" else self.app.Presentations
        matches = [books.Item(i) for i in range(1, books.Count + 1)
                   if Path(books.Item(i).FullName).resolve() == self.document]
        if len(matches) != 1:
            raise NativePreconditionError("Нужен один открытый exact FullName")
        self.book = matches[0]
        self.ui = Application(backend="uia").connect(process=pid)

    def _main_window(self):
        title = self.document.name
        candidates = [w for w in self.ui.windows() if title.lower() in w.window_text().lower()]
        if len(candidates) != 1:
            raise NativePreconditionError("Неоднозначное native окно документа")
        return candidates[0]

    def reopen_editor(self) -> None:
        """Public host selection + настоящая кнопка ленты; не setter модели редактора."""
        if any(w.window_text() == "Слайдер Диаграммы" for w in self.ui.windows()):
            raise NativePreconditionError("Уже открыт редактор этого host")
        shapes = []
        if self.host == "excel":
            for i in range(1, self.book.Worksheets.Count + 1):
                sheet = self.book.Worksheets.Item(i)
                for j in range(1, sheet.Shapes.Count + 1):
                    shape = sheet.Shapes.Item(j)
                    if self.chart_id in str(shape.Name):
                        shapes.append((sheet, shape))
        else:
            for i in range(1, self.book.Slides.Count + 1):
                slide = self.book.Slides.Item(i)
                for j in range(1, slide.Shapes.Count + 1):
                    shape = slide.Shapes.Item(j)
                    if self.chart_id in str(shape.Title):
                        shapes.append((slide, shape))
                    else:
                        for k in range(1, shape.Tags.Count + 1):
                            if self.chart_id in str(shape.Tags.Value(k)):
                                shapes.append((slide, shape))
                                break
        if len(shapes) != 1:
            raise NativePreconditionError("Целевая host shape отсутствует или неоднозначна")
        container, shape = shapes[0]
        # Это отдельный native host API seam, не доказательство выбора мышью.
        if self.host == "excel":
            self.book.Activate()
            container.Activate()
        else:
            self.book.Windows.Item(1).Activate()
            self.app.ActiveWindow.View.GotoSlide(container.SlideIndex)
        shape.Select()
        window = self._main_window()
        window.set_focus()
        tabs = [w for w in window.descendants(control_type="TabItem")
                if " ".join(w.window_text().split()) == "Слайдер Диаграммы"]
        if len(tabs) != 1:
            raise NativePreconditionError("Не найдена единственная вкладка Slider")
        tabs[0].select()
        buttons = [w for w in window.descendants(control_type="Button")
                   if " ".join(w.window_text().split()) == "Изменить диаграмму"]
        if len(buttons) != 1:
            raise NativePreconditionError("Не найдена единственная native кнопка Edit")
        buttons[0].click_input()

    def save_document(self) -> None:
        window = self._main_window()
        window.set_focus()
        window.type_keys("^s")
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            if self.book.Saved:
                return
            time.sleep(.1)
        raise NativePreconditionError("Не подтверждён native Saved state")

    def release(self) -> None:
        self.book = None
        self.app = None
        gc.collect()
