import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import native_content as c


class ContentTests(unittest.TestCase):
    def test_file_boundary(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(c,"INBOX",Path(tmp)):
            (Path(tmp)/"test.csv").write_text("a,b\n1,2\n")
            self.assertEqual(c.profile_csv("test.csv")["records"],1)
            for bad in ("../test.csv",".env","test.csv:stream","CON.txt"):
                with self.assertRaises(ValueError):
                    c.checksum(bad)

    def test_analysis(self):
        self.assertEqual(c.dependencies(["plan>execute"])["order"],["plan","execute"])
        self.assertEqual(c.histogram([1,1])["counts"],[2])
        self.assertEqual(c.words("A a")["frequencies"],[("a",2)])

    def test_staged_formats(self):
        import wave
        from PIL import Image
        with tempfile.TemporaryDirectory() as tmp, patch.object(c,"INBOX",Path(tmp)):
            root=Path(tmp)
            (root/"note.txt").write_text("hello")
            self.assertEqual(c.document_excerpt("note.txt")["excerpt"],"hello")
            self.assertEqual(c.checksum("note.txt")["bytes"],5)
            Image.new("RGB",(3,2)).save(root/"test.png")
            self.assertEqual(c.image_info("test.png")["width"],3)
            with wave.open(str(root/"test.wav"),"wb") as out:
                out.setparams((1,1,8000,0,"NONE",""))
                out.writeframes(bytes(8000))
            self.assertEqual(c.audio_info("test.wav")["seconds"],1)

    def test_extended(self):
        import openpyxl
        import zipfile
        with tempfile.TemporaryDirectory() as tmp, patch.object(c,"INBOX",Path(tmp)):
            root=Path(tmp)
            (root/"group.csv").write_text("name,cost\na,2\na,3")
            self.assertEqual(c.group_csv("group.csv","name","cost")["groups"][0]["total"],5)
            book=openpyxl.Workbook()
            book.active.append(["hello",1])
            book.save(root/"demo.xlsx")
            self.assertEqual(c.sheet_profile("demo.xlsx","Sheet")["sampled_numeric"],1)
            with zipfile.ZipFile(root/"oversize.xlsx","w",zipfile.ZIP_DEFLATED) as z:
                z.writestr("x.xml","z"*4000001)
            with self.assertRaises(ValueError):
                c.sheet_profile("oversize.xlsx","Sheet")
            self.assertEqual(c.fuzzy_match("Ava",["Eva","Ava"])["matches"][0]["text"],"Ava")
