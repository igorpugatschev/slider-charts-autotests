"""Binding guards без импорта pywin32, подключения COM и GUI."""
from types import SimpleNamespace
import unittest
from unittest.mock import Mock

from ms_cf.native_windows import application_hwnd, NativePreconditionError


class ApplicationHwndTests(unittest.TestCase):
    def test_integer_property(self):
        for value in (1, 1183374, (1 << 63) - 1):
            with self.subTest(value=value):
                self.assertEqual(application_hwnd(SimpleNamespace(Hwnd=value)), value)

    def test_zero_argument_method_called_once(self):
        method = Mock(return_value=1183374)
        self.assertEqual(application_hwnd(SimpleNamespace(Hwnd=method)), 1183374)
        method.assert_called_once_with()

    def test_signed_long_preserves_handle_bits(self):
        self.assertEqual(application_hwnd(SimpleNamespace(Hwnd=-1)), 0xFFFFFFFF)
        self.assertEqual(application_hwnd(SimpleNamespace(Hwnd=-(1 << 31))), 1 << 31)

    def test_rejects_invalid_property_and_method_results(self):
        for value in (None, True, False, 0, "1183374", 1.5, -(1 << 31) - 1, 1 << 64):
            for method in (False, True):
                with self.subTest(value=value, method=method):
                    member = (lambda v=value: v) if method else value
                    with self.assertRaises(NativePreconditionError):
                        application_hwnd(SimpleNamespace(Hwnd=member))

    def test_missing_property_is_precondition(self):
        with self.assertRaises(NativePreconditionError):
            application_hwnd(object())

    def test_dispatch_failure_preserves_cause(self):
        error = RuntimeError("dispatch failure")
        with self.assertRaises(NativePreconditionError) as caught:
            application_hwnd(SimpleNamespace(Hwnd=Mock(side_effect=error)))
        self.assertIs(caught.exception.__cause__, error)


if __name__ == "__main__":
    unittest.main()
