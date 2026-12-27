"""Offline, ordinary visual preview. No live application, provider, network or credentials."""
from pathlib import Path
import os
import unittest
from playwright.sync_api import sync_playwright

ENTRY=Path(__file__).with_name("index.html")
class BrowserPreview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not ENTRY.is_file():
            raise AssertionError("Missing standalone browser compatibility preview")
        cls.html=ENTRY.read_text(encoding="utf-8")
        cls.p=sync_playwright().start()
        # Use the existing OS sandbox; never weaken it if startup is denied.
        try:
            cls.browser=cls.p.chromium.launch(executable_path=os.environ.get("CHROMIUM","/usr/bin/chromium"), chromium_sandbox=True, headless=True)
        except Exception:
            cls.p.stop()
            raise
    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.p.stop()
    def open_page(self,width=320):
        context=self.browser.new_context(viewport={"width":width,"height":900},offline=True)
        page=context.new_page()
        external=[]
        page.route("**/*",lambda route: (external.append(route.request.url),route.abort()))
        page.set_content(self.html,wait_until="load")
        return context,page,external
    def test_state_and_language_and_no_external_requests(self):
        ctx,page,leaks=self.open_page()
        try:
            self.assertTrue(page.locator("#open-local").is_disabled())
            self.assertIn("НЕ ПОДТВЕРЖДЁН",page.locator("#chatgpt-status").inner_text().upper())
            page.locator("#scenario").select_option("local-preview")
            self.assertIn("ИМИТАЦИЯ",page.locator("#browser-status").inner_text().upper())
            self.assertTrue(page.locator("#open-local").is_disabled())
            page.locator("#language").select_option("en")
            self.assertEqual(page.locator("html").get_attribute("lang"),"en")
            self.assertIn("SIMULATED",page.locator("#browser-status").inner_text().upper())
            self.assertIn("NOT VERIFIED",page.locator("#chatgpt-status").inner_text().upper())
            self.assertIn("NOT REQUESTED",page.locator("#report-status").inner_text().upper())
            self.assertEqual(leaks,[])
        finally:ctx.close()
    def test_mobile_theme_and_keyboard(self):
        for width in (320,360,560,1280):
            ctx,page,leaks=self.open_page(width)
            try:
                self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"),width)
                page.locator("#language").focus()
                self.assertEqual(page.evaluate("document.activeElement.id"),"language")
                page.keyboard.press("Tab")
                self.assertEqual(page.evaluate("document.activeElement.id"),"theme")
                page.locator("#theme").select_option("dark")
                self.assertEqual(page.locator("html").get_attribute("data-theme"),"dark")
                self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"),width)
                self.assertTrue(page.locator("#open-local").is_disabled())
                self.assertEqual(leaks,[])
            finally:ctx.close()

if __name__=="__main__": unittest.main(verbosity=2)
