"""Isolated API/DB regression checks; never writes test data to surveillance.db."""
import os
import sys
import tempfile
from pathlib import Path
import unittest
import asyncio
import json

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
TEST_DIR = tempfile.TemporaryDirectory(prefix="frontier-tests-")
os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///" + str(Path(TEST_DIR.name) / "test.db").replace("\\", "/")
os.environ["DEBUG"] = "false"
os.environ["ENABLE_VISION"] = "false"

from app.main import app
from app.database import init_db, close_db
from app.camera_sources import validate_source
from app.faces import normalize_embedding
from app.routers.cameras import _build_rtsp_url
import httpx


class Repairs(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        await init_db()
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")

    async def asyncTearDown(self):
        await self.client.aclose()
        await close_db()

    async def test_camera_crud_offline_and_validation(self):
        created = await self.client.post('/cameras', json={'id': 'TEST-CAM', 'name': 'API regression camera'})
        self.assertEqual(created.status_code, 201, created.text)
        self.assertEqual(created.json()['status'], 'OFFLINE')
        duplicate = await self.client.post('/cameras', json={'id': 'TEST-CAM', 'name': 'Must not overwrite'})
        self.assertEqual(duplicate.status_code, 409)
        invalid = await self.client.patch('/cameras/TEST-CAM', json={'stream_url': 'rtsp://host:bad'})
        self.assertEqual(invalid.status_code, 422)
        edited = await self.client.patch('/cameras/TEST-CAM', json={'name': 'Edited', 'stream_url': ''})
        self.assertEqual(edited.status_code, 200, edited.text)
        self.assertEqual(edited.json()['rtsp_url'], '')
        self.assertEqual((await self.client.post('/cameras/TEST-CAM/snapshot')).status_code, 503)
        self.assertEqual((await self.client.delete('/cameras/TEST-CAM')).status_code, 204)
        self.assertEqual((await self.client.get('/cameras/TEST-CAM')).status_code, 404)

    async def test_major_read_routes(self):
        for path in ['/health', '/cameras', '/cameras/count', '/alerts', '/detections', '/threat-events',
                     '/threat-events/count', '/vehicles/records', '/vehicles/anpr', '/vehicles/suspects', '/vehicles/stats',
                     '/incidents', '/infrastructure', '/timetables', '/analytics/summary', '/reports/stats',
                     '/persons/records', '/persons/recent-detections', '/reports/alerts.csv', '/reports/summary.txt']:
            response = await self.client.get(path)
            self.assertEqual(response.status_code, 200, f'{path}: {response.text}')

    async def test_face_errors(self):
        response = await self.client.post('/persons/match', files={'file': ('empty.jpg', b'', 'image/jpeg')})
        self.assertEqual(response.status_code, 400)
        response = await self.client.get('/persons/records?limit=10000')
        self.assertEqual(response.status_code, 422)

    def test_sources_credentials_and_embeddings(self):
        self.assertEqual(validate_source('rtsp://user:password@camera:554/live'), 'rtsp://user:password@camera:554/live')
        self.assertEqual(validate_source('webcam://device:1'), 'webcam://device:1')
        for source in ['http://', 'rtsp://host:99999', 'nonsense']:
            with self.assertRaises(ValueError): validate_source(source)
        self.assertIn('user:p%40ss%20@', _build_rtsp_url('rtsp://camera/live', 'user', 'p@ss '))
        for value in ['bad json', '[1,2]', [0.0]*512, [float('nan')]*512]:
            self.assertIsNone(normalize_embedding(value))
        self.assertAlmostEqual(float((normalize_embedding([1.0]*512)**2).sum()), 1.0, places=5)

    async def test_real_face_registration_matching(self):
        sample = os.environ.get('AUDIT_FACE_SAMPLE')
        if not sample:
            self.skipTest('Set AUDIT_FACE_SAMPLE to an authorized image')
        from app.vision import vision_worker
        import app.faces as faces
        faces.FACE_DIR = Path(TEST_DIR.name) / 'faces'
        await asyncio.to_thread(vision_worker._load_face_model)
        self.assertIsNotNone(vision_worker._face_app, vision_worker._face_error)
        data = Path(sample).read_bytes()
        def upload(): return {'file': ('reference.jpg', data, 'image/jpeg')}
        detected = await self.client.post('/persons/faces', files=upload())
        self.assertEqual(detected.status_code, 200, detected.text)
        self.assertGreater(len(detected.json()), 1)
        ambiguous = await self.client.post('/persons/records', files=upload(), data={'name': 'Authorized audit sample'})
        self.assertEqual(ambiguous.status_code, 422)
        created = await self.client.post('/persons/records', files=upload(), data={'name': 'Authorized audit sample', 'face_index': '0'})
        self.assertEqual(created.status_code, 201, created.text)
        identity = created.json()['id']
        self.assertEqual(created.json()['embedding_dim'], 512)
        self.assertTrue((faces.FACE_DIR / f'{identity}.jpg').is_file())
        matched = await self.client.post('/persons/match', files=upload(), data={'face_index': '0'})
        self.assertEqual(matched.status_code, 200, matched.text)
        self.assertEqual(matched.json()['matches'][0]['id'], identity)
        self.assertGreater(matched.json()['matches'][0]['confidence'], 0.99)
        self.assertEqual((await self.client.get('/persons/records')).json()[0]['name'], 'Authorized audit sample')
        updated = await self.client.patch('/persons/records/' + identity, json={'name': 'Updated audit label', 'details': 'Isolated test record'})
        self.assertEqual(updated.status_code, 200)
        duplicate = await self.client.post('/persons/records', files=upload(), data={'name': 'Duplicate', 'face_index': '0'})
        self.assertEqual(duplicate.status_code, 409)
        self.assertEqual((await self.client.delete('/persons/records/' + identity)).status_code, 204)
        print('REAL FACE FLOW:', json.dumps({'faces': len(detected.json()), 'similarity': matched.json()['matches'][0]['confidence'], 'match_ms': matched.json()['processing_time_ms']}))

if __name__ == '__main__':
    unittest.main(verbosity=2)
