"""Offline real-browser regression: generated registry checklist must wrap at mobile width."""
from pathlib import Path
import json
import os
import unittest
from playwright.sync_api import sync_playwright

ENTRY=Path(__file__).resolve().parents[1]/"documentation"/"SETUP_WIZARD.html"
KEY="ZNECT_PROJECT_REGISTRY"

def fictional_registry(count):
    return {"version":1,"projects":[{"id":f"fixture-{i:03d}","name":f"Локальный проект {i:03d}","repositories":[{"fullName":f"demo/app-{i:03d}"}],"components":[],"connections":[{"id":f"connection-{i:03d}","provider":"circleci","projectSlug":f"gh/demo/app-{i:03d}"}]} for i in range(1,count+1)]}

class WizardMobileChecklist(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        assert ENTRY.is_file()
        cls.p=sync_playwright().start()
        try:
            cls.browser=cls.p.chromium.launch(executable_path=os.environ.get("CHROMIUM","/usr/bin/chromium"),chromium_sandbox=True,headless=True,timeout=15000,args=["--disable-background-networking"])
        except Exception:
            cls.p.stop()
            raise

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.p.stop()

    def verify_case(self,width,language,theme,count):
        url=ENTRY.as_uri()
        ctx=self.browser.new_context(viewport={"width":width,"height":920},offline=True,locale="ru-RU" if language=="ru" else "en-US",color_scheme=theme,accept_downloads=False)
        leaks=[];errors=[];dialogs=[]
        ctx.route("**/*",lambda route:route.continue_() if route.request.url==url else (leaks.append(route.request.url),route.abort()))
        page=ctx.new_page()
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.on("download",lambda _:leaks.append("unexpected download"))
        def confirm(dialog):
            dialogs.append(dialog.type)
            if dialog.type=="confirm":dialog.accept()
            else:dialog.dismiss()
        page.on("dialog",confirm)
        page.set_default_timeout(5000)
        expected=fictional_registry(count)
        try:
            page.goto(url,wait_until="load")
            self.assertEqual(page.locator("html").get_attribute("lang"),language)
            page.locator("details").first.locator("summary").click()
            page.locator("#import-json").fill(json.dumps(expected,ensure_ascii=False,separators=(",",":")))
            page.locator("#import").click()
            self.assertEqual(page.locator("#projects>fieldset").count(),count)
            self.assertEqual(page.evaluate("document.documentElement.scrollWidth"),width)
            page.locator("#generate").focus()
            page.keyboard.press("Enter")
            raw=page.locator("#registry").input_value()
            self.assertEqual(json.loads(raw),expected)
            variables=json.loads(page.locator("#variables").input_value())
            if count==1:
                self.assertEqual(variables,{KEY:raw})
            else:
                n=int(variables[KEY].split(":")[1])
                self.assertGreater(n,1)
                self.assertLessEqual(n,16)
                names=[f"{KEY}_PART_{i:02d}" for i in range(1,n+1)]
                self.assertEqual(set(variables),{KEY,*names})
                self.assertEqual("".join(variables[name] for name in names),raw)
                self.assertTrue(all(len(variables[name].encode("utf-8"))<=4096 for name in names))
            items=page.locator("#registry-variable-review-list li")
            texts=items.all_inner_texts()
            label="Байты UTF-8:" if language=="ru" else "UTF-8 bytes:"
            self.assertEqual(texts,[f"{name} · {label} {len(value.encode('utf-8'))}" for name,value in variables.items()])
            self.assertEqual(dialogs,["confirm"])
            self.assertEqual(leaks,[])
            self.assertEqual(errors,[])
            # These are actual rendered metrics, not textual CSS assertions.
            scroll=page.evaluate("document.documentElement.scrollWidth")
            sizes=items.evaluate_all("(rows)=>rows.map(e=>({text:e.textContent,scroll:e.scrollWidth,client:e.clientWidth}))")
            print(json.dumps({"width":width,"locale":language,"theme":theme,"count":count,"bytes":len(raw.encode("utf-8")),"variables":len(variables),"scrollWidth":scroll,"overflows":[x for x in sizes if x["scroll"]>x["client"]],"network":len(leaks),"pageErrors":len(errors)},ensure_ascii=False),flush=True)
            self.assertLessEqual(scroll,width)
            self.assertTrue(all(x["scroll"]<=x["client"] for x in sizes),sizes)
        finally:
            ctx.close()

    def test_fragmented_registry_checklist_mobile(self):
        for width,language,theme in [(320,"ru","dark"),(320,"en","light"),(360,"ru","light"),(360,"en","dark")]:
            with self.subTest(width=width,language=language,theme=theme):
                self.verify_case(width,language,theme,200)

    def test_single_registry_checklist_mobile_control(self):
        for language,theme in [("ru","dark"),("en","light")]:
            with self.subTest(language=language,theme=theme):
                self.verify_case(320,language,theme,1)

if __name__=="__main__":
    unittest.main(verbosity=2)
