"""Независимые проверки OPC producer: targets, коллизии, побайтовая сохранность."""
import hashlib, importlib.util, pathlib, tempfile, unittest, zipfile, xml.etree.ElementTree as E
PATH=pathlib.Path(__file__).parents[1]/'r7-desktop'/'developer-cf-two-slides.py'
SPEC=importlib.util.spec_from_file_location('producer',PATH);M=importlib.util.module_from_spec(SPEC);SPEC.loader.exec_module(M)
def fixture(file,payload,absolute=False,dangling=False,duplicate_id=False,duplicate_part=False):
 target='/ppt/embeddings/oleObject1.bin' if absolute else '../embeddings/oleObject1.bin'
 if dangling:target='../embeddings/missing.bin'
 rel=f'<Relationships xmlns="{M.R}"><Relationship Id="rIdOle" Type="{M.O}/oleObject" Target="{target}"/></Relationships>'
 if duplicate_id:rel=rel.replace('</Relationships>',f'<Relationship Id="rIdOle" Type="{M.O}/oleObject" Target="{target}"/></Relationships>')
 parts={'[Content_Types].xml':f'<Types xmlns="{M.C}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="bin" ContentType="application/vnd.openxmlformats-officedocument.oleObject"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>',
 'ppt/presentation.xml':f'<p:presentation xmlns:p="{M.P}" xmlns:r="{M.O}"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>',
 'ppt/_rels/presentation.xml.rels':f'<Relationships xmlns="{M.R}"><Relationship Id="rId1" Type="{M.O}/slide" Target="slides/slide1.xml"/></Relationships>',
 'ppt/slides/slide1.xml':f'<p:sld xmlns:p="{M.P}" xmlns:r="{M.O}"><p:cSld><p:spTree><p:graphicFrame><p:oleObj r:id="rIdOle"/></p:graphicFrame></p:spTree></p:cSld></p:sld>',
 'ppt/slides/_rels/slide1.xml.rels':rel,'ppt/embeddings/oleObject1.bin':payload}
 with zipfile.ZipFile(file,'w') as z:
  for name,data in parts.items():z.writestr(name,data)
  if duplicate_part:z.writestr('ppt/slides/slide1.xml',parts['ppt/slides/slide1.xml'])
class ProducerTests(unittest.TestCase):
 def setUp(self):self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.first=pathlib.Path(self.tmp.name)/'a.pptx';self.second=pathlib.Path(self.tmp.name)/'b.pptx';self.output=pathlib.Path(self.tmp.name)/'out.pptx';fixture(self.first,b'FIRST_NATIVE_BINARY_MODEL');fixture(self.second,b'SECOND_DIFFERENT_NATIVE_BINARY_MODEL',absolute=True)
 def test_two_distinct_payloads_preserved_and_absolute_targets_resolve(self):
  M.build(self.first,self.second,self.output)
  with zipfile.ZipFile(self.output) as z:
   self.assertEqual(len(z.namelist()),len(set(z.namelist())))
   self.assertIn("ppt/slides/slide2.xml",z.namelist());self.assertIn("ppt/slides/_rels/slide2.xml.rels",z.namelist())
   self.assertIn(b"<Relationship ",z.read("ppt/slides/_rels/slide2.xml.rels"));self.assertNotIn(b"<ns0:Relationship",z.read("ppt/slides/_rels/slide2.xml.rels"))
   self.assertEqual(len(E.fromstring(z.read('ppt/presentation.xml')).find('{'+M.P+'}sldIdLst')),2)
   bins=[z.read(n) for n in z.namelist() if n.endswith('.bin')];self.assertCountEqual([hashlib.sha256(b).hexdigest() for b in bins],[hashlib.sha256(b).hexdigest() for b in [b'FIRST_NATIVE_BINARY_MODEL',b'SECOND_DIFFERENT_NATIVE_BINARY_MODEL']])
   for name in z.namelist():
    if not name.endswith('.rels'):continue
    owner=M.posixpath.join(M.posixpath.dirname(M.posixpath.dirname(name)),M.posixpath.basename(name)[:-5]);rels=E.fromstring(z.read(name));ids=[r.get('Id') for r in rels];self.assertEqual(len(ids),len(set(ids)))
    for r in rels:self.assertIn(M.posixpath.normpath(M.posixpath.join(M.posixpath.dirname(owner),r.get('Target'))).lstrip('/'),z.namelist())
 def test_dangling_target_rejected_without_output(self):
  fixture(self.second,b'B',dangling=True)
  with self.assertRaisesRegex(ValueError,'Dangling'):M.build(self.first,self.second,self.output)
  self.assertFalse(self.output.exists())
 def test_duplicate_rel_id_rejected(self):
  fixture(self.second,b'B',duplicate_id=True)
  with self.assertRaisesRegex(ValueError,'Duplicate relationship'):M.build(self.first,self.second,self.output)
 def test_duplicate_part_rejected(self):
  fixture(self.second,b'B',duplicate_part=True)
  with self.assertRaisesRegex(ValueError,'Duplicate OPC'):M.build(self.first,self.second,self.output)
if __name__=='__main__':unittest.main()
