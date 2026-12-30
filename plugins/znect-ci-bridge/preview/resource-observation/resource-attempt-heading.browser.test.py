"""Offline real-browser regression: chosen fictional attempts have distinguishable native selector prefixes."""
from pathlib import Path
import json
import os
import unittest
from playwright.sync_api import sync_playwright

ENTRY=Path(__file__).with_name("index.html").resolve()
EVIDENCE=os.environ.get("EVIDENCE_DIR")

class AttemptHeadingBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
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

    def verify_case(self,width,language):
        url=ENTRY.as_uri()
        context=self.browser.new_context(viewport={"width":width,"height":920},offline=True,locale="en-US",color_scheme="dark",accept_downloads=False)
        leaks=[];errors=[]
        context.route("**/*",lambda route:route.continue_() if route.request.url==url else (leaks.append(route.request.url),route.abort()))
        page=context.new_page()
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.on("download",lambda _:leaks.append("unexpected download"))
        page.set_default_timeout(5000)
        try:
            page.goto(url,wait_until="load")
            scenario=page.locator("#resource-scenario")
            locale=page.locator("#resource-language")
            first=page.locator("#resource-attempt-baseline")
            second=page.locator("#resource-attempt-current")
            status=page.locator("#resource-attempt-compare-result")
            values=page.locator("#resource-attempt-compare-values")
            locale.select_option(language)
            scenario.select_option("observed")
            summary=page.locator("#resource-attempts-title")
            summary.focus()
            page.keyboard.press("Enter")
            self.assertTrue(page.locator("#resource-attempts").evaluate("(e)=>e.open"))
            page.keyboard.press("Tab")
            self.assertEqual(page.evaluate("document.activeElement.id"),"resource-attempt-baseline")
            page.keyboard.press("Tab")
            self.assertEqual(page.evaluate("document.activeElement.id"),"resource-attempt-current")
            self.assertEqual(first.locator("option").evaluate_all("(a)=>a.map(e=>e.value)"),["","1","2","3"])
            self.assertEqual(second.locator("option").evaluate_all("(a)=>a.map(e=>e.value)"),["","1","2","3"])
            # Retain exact old localized full project/pipeline/workflow/job/attempt string.
            words=("Проект","Pipeline","Процесс","Задание","Попытка") if language=="ru" else ("Project","Pipeline","Workflow","Job","Attempt")
            context_text=f"{words[0]}: demo-project · {words[1]}: demo-pipeline-01 · {words[2]}: verify"
            identities=[("unit-tests",1),("unit-tests",2),("lint",1)]
            old_labels=[f"{context_text} · {words[3]}: {job} · {words[4]}: {attempt}" for job,attempt in identities]
            headings=[f"{job} · {words[4]} {attempt}" for job,attempt in identities]
            rows=page.locator("#resource-attempt-list .attempt-card h3").all_inner_texts()
            self.assertEqual(rows,headings)
            labels1=first.locator("option").all_inner_texts()[1:]
            labels2=second.locator("option").all_inner_texts()[1:]
            self.assertEqual(labels1,labels2)
            self.assertEqual(len(labels1),len(old_labels))
            self.assertTrue(all(label.endswith(identity) for label,identity in zip(labels1,old_labels)))
            first.select_option("1")
            second.select_option("2")
            self.assertEqual(status.get_attribute("data-kind"),"comparable")
            self.assertTrue(values.is_visible())
            self.assertIn("-0.125",page.locator("#resource-attempt-compare-credits").inner_text())
            self.assertIn("-1000",page.locator("#resource-attempt-compare-duration").inner_text())
            metrics=[]
            for select,prefix in [(first,headings[0]),(second,headings[1])]:
                measure=select.evaluate("""(node,heading)=>{const s=getComputedStyle(node),c=document.createElement('canvas').getContext('2d');c.font=s.font;const text=node.selectedOptions[0].textContent;const available=node.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight)-24;let visible='';for(const ch of text){if(c.measureText(visible+ch).width>available)break;visible+=ch;}return {text,heading,headingWidth:c.measureText(heading).width,available,conservativePrefix:visible};}""",prefix)
                metrics.append(measure)
            self.assertEqual(page.evaluate("document.documentElement.scrollWidth"),width)
            page.locator("#resource-attempt-compare-title").scroll_into_view_if_needed()
            if EVIDENCE:
                out=Path(EVIDENCE);out.mkdir(parents=True,exist_ok=True)
                page.screenshot(path=str(out/f"attempt-{width}-{language}.png"),animations="disabled")
            # Verify reverse pair, rejection and locale-preserved selection independently.
            first.select_option("2");second.select_option("1")
            self.assertIn("+0.125",page.locator("#resource-attempt-compare-credits").inner_text())
            self.assertIn("+1000",page.locator("#resource-attempt-compare-duration").inner_text())
            locale.select_option("en" if language=="ru" else "ru")
            self.assertEqual([first.input_value(),second.input_value()],["2","1"])
            self.assertTrue(page.locator("#resource-attempts").evaluate("(e)=>e.open"))
            locale.select_option(language)
            self.assertEqual([first.input_value(),second.input_value()],["2","1"])
            second.select_option("2")
            self.assertEqual(status.get_attribute("data-kind"),"not-comparable")
            self.assertFalse(values.is_visible())
            second.select_option("3")
            self.assertEqual(status.get_attribute("data-kind"),"not-comparable")
            scenario.select_option("zero-observed")
            self.assertEqual([first.input_value(),second.input_value()],["",""])
            self.assertTrue(first.is_disabled() and second.is_disabled())
            self.assertFalse(values.is_visible())
            self.assertEqual(leaks,[])
            self.assertEqual(errors,[])
            print(json.dumps({"width":width,"locale":language,"labels":labels1,"measures":metrics,"network":len(leaks),"pageErrors":len(errors)},ensure_ascii=False),flush=True)
            # Old identity remains verbatim as suffix. Front-loaded exact distinguishing heading fits
            # even under a conservative text-width estimate allowing 24px for the native dropdown arrow.
            self.assertEqual(labels1,[heading+" · "+identity for heading,identity in zip(headings,old_labels)])
            self.assertTrue(all(a["headingWidth"]<=a["available"] and a["conservativePrefix"].startswith(a["heading"]) for a in metrics),metrics)
        finally:
            context.close()

    def test_mobile_and_desktop_distinguish_selected_attempts(self):
        for width,language in [(320,"en"),(320,"ru"),(1280,"en"),(1280,"ru")]:
            with self.subTest(width=width,language=language):
                self.verify_case(width,language)

if __name__=="__main__":
    unittest.main(verbosity=2)
