import os
os.environ.update(SECRET_KEY="test", DATABASE_URL="sqlite:///:memory:")
from app import app

c = app.test_client()

def user(email):
    r = c.post("/api/register", json={"email": email, "password": "longpassword1"})
    assert r.status_code == 201
    return {"Authorization": "Bearer " + r.get_json()["token"]}

a, b = user("a@x.co"), user("b@x.co")
home = c.get("/")
assert home.status_code == 200 and b"Your link library" in home.data
assert c.get("/static/dashboard.js").status_code == 200
assert c.get("/static/dashboard.css").status_code == 200
assert c.post("/api/register", json={"email": "alice+tabtidy@gmail.com", "password": "longpassword1"}).status_code == 201
assert c.post("/api/register", json={"email": "bob@example.org", "password": "longpassword1"}).status_code == 201
assert c.post("/api/register", json={"email": "ALICE+TABTIDY@GMAIL.COM", "password": "longpassword1"}).status_code == 409
assert c.get("/api/me").status_code == 401
assert c.get("/api/me", headers=a).get_json()["email"] == "a@x.co"
assert c.patch("/api/me", json={"current_password": "wrongpassword", "email": "new@x.co"}, headers=a).status_code == 401
assert c.patch("/api/me", json={"current_password": "longpassword1", "email": "b@x.co"}, headers=a).status_code == 409
changed = c.patch("/api/me", json={"current_password": "longpassword1", "email": "new@x.co"}, headers=a)
assert changed.status_code == 200 and changed.get_json()["email"] == "new@x.co"
assert c.post("/api/login", json={"email": "new@x.co", "password": "longpassword1"}).status_code == 200
assert c.patch("/api/me", json={"current_password": "longpassword1", "new_password": "newlongpassword1"}, headers=a).status_code == 200
assert c.post("/api/login", json={"email": "new@x.co", "password": "newlongpassword1"}).status_code == 200
login = c.post("/api/login", json={"email": "new@x.co", "password": "newlongpassword1"})
assert login.status_code == 200 and login.get_json()["token"]
link = {"url": "example.com/a", "name": "Ex", "use_case": "Research"}
r = c.post("/api/links", json=link, headers=a); assert r.status_code == 201
i = r.get_json()["id"]
assert c.post("/api/links", json=link, headers=a).status_code == 200
updated = c.post("/api/links", json={"url": link["url"], "name": "Ex", "use_case": "Planning", "collection": "Work"}, headers=a)
assert updated.status_code == 200 and updated.get_json()["use_case"] == "Planning"
assert updated.get_json()["collection"] == "Work"
assert c.post("/api/links", json={"url": link["url"], "name": "Ex"}, headers=a).get_json()["use_case"] == "Planning"
assert c.post("/api/links", json={"url": "javascript:alert(1)"}, headers=a).status_code == 400
assert c.get("/api/links").status_code == 401
assert c.get("/api/admin/users", headers=a).status_code == 403
assert c.delete(f"/api/links/{i}", headers=b).status_code == 404
assert len(c.get("/api/links?q=planning", headers=a).get_json()) == 1
assert c.patch(f"/api/links/{i}", json={"use_case": "Later"}, headers=a).get_json()["use_case"] == "Later"
assert c.delete(f"/api/links/{i}", headers=a).status_code == 204
assert c.get("/api/links", headers=b).get_json() == []
print("ALL TESTS PASSED")
