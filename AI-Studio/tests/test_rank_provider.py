import copy
import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location('rank_provider',Path(__file__).resolve().parents[1]/'bridge'/'rank_provider.py')
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
parse=module.parse

class OrganicTest(unittest.TestCase):
 def setUp(self):
  self.term='coastal guide';self.market='River City,Georgia,United States';self.site='https://example.com/'
  self.payload={'search_metadata':{'status':'Success'},'search_parameters':{'engine':'google','device':'desktop',
   'q':self.term,'google_domain':'google.com','gl':'us','hl':'en','location_used':self.market},
   'organic_results':[{'position':i,'link':f'https://site{i}.com/path','title':f'Result {i}'} for i in range(1,9)],
   'local_results':{'places':[{'title':'Example','position':1}]},'ads':[{'link':'https://example.com/'}]}
 def run_parse(self,payload=None,**kw):
  return parse(self.payload if payload is None else payload,kw.get('term',self.term),kw.get('market',self.market),kw.get('site',self.site))
 def test_absence_is_not_zero(self):
  row=self.run_parse();self.assertEqual(row,{'term':self.term,'position':None,'title':'','second':None,
    'top':[f'site{i}.com' for i in range(1,6)],'history':[],'depth':8})
 def test_host_matching_second_and_sanitized_title(self):
  self.payload['organic_results'][3].update(link='https://WWW.Example.COM/a?q=x',title=' A\nuseful\u202eguide '+('x'*210))
  self.payload['organic_results'][6].update(link='http://example.com')
  r=self.run_parse();self.assertEqual((r['position'],r['second'],r['depth']),(4,7,8));self.assertEqual(r['top'][3],'example.com')
  self.assertTrue(r['title'].startswith('A usefulguide'));self.assertEqual(len(r['title']),200);self.assertNotIn('\u202e',r['title'])
 def test_title_optional_and_location_normalization(self):
  self.payload['organic_results'][0]={'position':1,'link':'https://example.com'}
  self.payload['search_parameters']['location_used']=' river city , GEORGIA , united states '
  r=self.run_parse();self.assertEqual((r['position'],r['title']),(1,''))
 def test_other_reviewed_us_city(self):
  target='River City,Florida,United States'
  self.payload['search_parameters']['location_used']=target
  self.payload['organic_results'][0].update(link='https://example.com/',title='S'*199+'🌊')
  self.assertEqual(self.run_parse(market=target)['title'],'S'*199)
  self.payload['search_parameters']['location_used']='River City,Florida,Canada'
  with self.assertRaises(ValueError):self.run_parse(market='River City,Florida,Canada')
 def test_exact_search_and_market(self):
  for field,value in [('engine','bing'),('device','mobile'),('q','other'),('google_domain','google.co.uk'),('gl','gb'),('hl','es'),('location_used','Other City,Georgia,United States'),('location_used','River City,Florida,United States'),('location_used','River  City,Georgia,United States')]:
   p=copy.deepcopy(self.payload);p['search_parameters'][field]=value
   with self.subTest(field=field,value=value),self.assertRaises(ValueError):self.run_parse(p)
  self.payload['search_metadata']['status']='Error'
  with self.assertRaises(ValueError):self.run_parse()
 def test_depth_and_positions(self):
  for bad in [[],self.payload['organic_results'][:4],self.payload['organic_results']+[{'position':i,'link':f'https://site{i}.com'} for i in range(9,22)]]:
   p=copy.deepcopy(self.payload);p['organic_results']=bad
   with self.assertRaises(ValueError):self.run_parse(p)
  for position in [0,2,True,'1',None]:
   p=copy.deepcopy(self.payload);p['organic_results'][0]['position']=position
   with self.assertRaises(ValueError):self.run_parse(p)
  p=copy.deepcopy(self.payload);p['organic_results'][2]['position']=2
  with self.assertRaises(ValueError):self.run_parse(p)
 def test_bad_urls_fail_closed(self):
  for url in ['https://user@site.com/','https://@site.com/','https://localhost/','https://host.localhost/',
   'https://127.0.0.1/','https://[::1]/','https://192.168.0.1/','https://site.com.evil/',
   'javascript:alert(1)','https://-bad.com/','https://bad..com/','https://site.com:9999/','https://café.com/']:
   if url=='https://site.com.evil/':
    # A valid unrelated hostname is never treated as the target.
    p=copy.deepcopy(self.payload);p['organic_results'][0]['link']=url;self.assertIsNone(self.run_parse(p)['position']);continue
   p=copy.deepcopy(self.payload);p['organic_results'][0]['link']=url
   with self.subTest(url=url),self.assertRaises(ValueError):self.run_parse(p)
 def test_bad_payload_and_input(self):
  for payload in [{},None,{'error':'offline'}, {'search_metadata':None,'search_parameters':{}}]:
   with self.assertRaises(ValueError):parse(payload,self.term,self.market,self.site)
  for options in [{'term':''},{'market':'River City,Georgia'},{'site':'https://127.0.0.1/'}]:
   with self.assertRaises(ValueError):self.run_parse(**options)
if __name__=='__main__':unittest.main()
