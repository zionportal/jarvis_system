"""Run the authorized Captain Morgan clinic test with the shared Drive Stack grant."""
import time

import httpx

from brain import local
from clinic_updates import emit
from codex_dispatch import enqueue
from captain_drive import credentials

OWNER = "captainmorgan.3000@gmail.com"
FOLDER = "1VNlFRBnAj4RunTZuR5_u3jGRTCKpg01s"
TEST = "clinic-drive-stack-captain-morgan-test-20261208"
DRIVE = "https://www.googleapis.com/drive/v3/files"


def main():
    creds = credentials()
    with httpx.Client(headers={"Authorization": "Bearer "+creds.token}, timeout=20) as api:
        identity = api.get("https://openidconnect.googleapis.com/v1/userinfo").raise_for_status().json()
        if identity.get("email") != OWNER or not identity.get("email_verified"):
            raise ValueError("Select Captain Morgan for this test")
        folder = api.get(DRIVE+"/"+FOLDER, params={"fields":"mimeType,capabilities(canAddChildren),trashed"}).raise_for_status().json()
        if folder["trashed"] or folder["mimeType"] != "application/vnd.google-apps.folder" or not folder["capabilities"]["canAddChildren"]:
            raise ValueError("Clinic folder unavailable for creation")
        key = enqueue("clinic", "Prepare one sentence for the description of a test Google Doc for Advanced Injury Care Clinic in East Nashville. Explain its purpose: verifying the Jarvis-to-Codex Drive Stack handoff. The authorized Drive executor handles file creation after your response.", TEST)["assignment"]
        for _ in range(180):
            with local() as db:
                state,result = db.execute("select state,result from codex_assignments where id=?", (key,)).fetchone()
            if state=="done":break
            if state=="failed":raise RuntimeError("Codex assignment failed")
            time.sleep(5)
        else:raise TimeoutError("Codex assignment still pending")
        query=f"trashed=false and '{FOLDER}' in parents and appProperties has {{ key='jarvisAssignment' and value='{key}' }}"
        files=api.get(DRIVE,params={"q":query,"fields":"files(id)"}).raise_for_status().json()["files"]
        if len(files)>1:raise RuntimeError("Multiple existing test files")
        docid=files[0]["id"] if files else api.post(DRIVE,json={
            "name":"Advanced Injury Care Clinic - Jarvis to Codex handoff test",
            "mimeType":"application/vnd.google-apps.document","parents":[FOLDER],
            "description":result[:1000],"appProperties":{"jarvisAssignment":key}
        }).raise_for_status().json()["id"]
        doc=api.get(DRIVE+"/"+docid,params={"fields":"parents,owners(emailAddress),mimeType,webViewLink"}).raise_for_status().json()
        if FOLDER not in doc["parents"] or OWNER not in [o.get("emailAddress") for o in doc["owners"]] or doc["mimeType"]!="application/vnd.google-apps.document":
            raise RuntimeError("Document verification failed")
        print(emit(TEST,"Zeus, your Captain Morgan test Google Doc is ready in Advanced Injury Care Clinic's East Nashville folder. "+doc["webViewLink"]),flush=True)

if __name__=="__main__":
    main()
