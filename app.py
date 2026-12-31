import os
from functools import wraps
from urllib.parse import urlsplit

from flask import Flask, g, jsonify, render_template, request
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from flask_sqlalchemy import SQLAlchemy
from itsdangerous import BadData, URLSafeTimedSerializer
from sqlalchemy.exc import IntegrityError
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import check_password_hash, generate_password_hash

app = Flask(__name__)
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1)
db_url = os.environ.get("DATABASE_URL", "sqlite:///tabtidy.db")
if db_url.startswith("postgres://"):
    db_url = "postgresql://" + db_url[11:]
app.config.update(SQLALCHEMY_DATABASE_URI=db_url, MAX_CONTENT_LENGTH=64 * 1024,
                  SQLALCHEMY_ENGINE_OPTIONS={"pool_pre_ping": True})
db = SQLAlchemy(app)
limiter = Limiter(get_remote_address, app=app, storage_uri="memory://")
tokens = URLSafeTimedSerializer(os.environ["SECRET_KEY"], salt="auth")


class User(db.Model):
    __tablename__ = "users"
    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(254), unique=True, nullable=False)
    password = db.Column(db.String(255), nullable=False)
    is_admin = db.Column(db.Boolean, nullable=False, default=False)


class Link(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.ForeignKey("users.id"), nullable=False, index=True)
    name = db.Column(db.String(200), nullable=False)
    url = db.Column(db.String(2000), nullable=False)
    use_case = db.Column(db.String(500), nullable=False, default="")
    collection = db.Column(db.String(80), nullable=False, default="Inbox")
    created = db.Column(db.DateTime, server_default=db.func.now())
    __table_args__ = (db.UniqueConstraint("user_id", "url"),)

    def data(self):
        return {k: getattr(self, k) for k in ("id", "name", "url", "use_case", "collection")}


def err(message, code=400):
    return jsonify(error=message), code


def body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def text(data, key, limit):
    return str(data.get(key) or "").strip()[:limit]


def clean_url(raw):
    raw = str(raw or "").strip()
    if "://" not in raw:
        raw = "https://" + raw
    try:
        p = urlsplit(raw)
        ok = p.scheme in ("http", "https") and "." in (p.hostname or "")
    except ValueError:
        return None
    return raw if ok and " " not in raw and len(raw) <= 2000 else None


def auth(admin=False):
    def wrap(fn):
        @wraps(fn)
        def inner(*args, **kwargs):
            token = request.headers.get("Authorization", "").removeprefix("Bearer ")
            try:
                g.user = db.session.get(User, tokens.loads(token, max_age=30 * 86400))
            except BadData:
                g.user = None
            if not g.user:
                return err("Please log in", 401)
            if admin and not g.user.is_admin:
                return err("Admins only", 403)
            return fn(*args, **kwargs)
        return inner
    return wrap


def session_for(user, code=200):
    return jsonify(token=tokens.dumps(user.id), is_admin=user.is_admin), code


@app.get("/healthz")
def health():
    db.session.execute(db.text("select 1"))
    return jsonify(ok=True)


@app.get("/")
def home():
    return render_template("index.html")


@app.post("/api/register")
@limiter.limit("5 per minute")
def register():
    data = body()
    email, password = text(data, "email", 254).lower(), str(data.get("password") or "")
    if "@" not in email or len(password) < 10:
        return err("Valid email and a password of 10+ characters required")
    user = User(email=email, password=generate_password_hash(password))
    db.session.add(user)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return err("Email already registered", 409)
    return session_for(user, 201)


@app.post("/api/login")
@limiter.limit("5 per minute")
def login():
    data = body()
    user = User.query.filter_by(email=text(data, "email", 254).lower()).first()
    if not user or not check_password_hash(user.password, str(data.get("password") or "")):
        return err("Wrong email or password", 401)
    return session_for(user)


@app.get("/api/me")
@auth()
def current_user():
    return jsonify(email=g.user.email)


@app.patch("/api/me")
@auth()
def update_current_user():
    data = body()
    current_password = str(data.get("current_password") or "")
    if not check_password_hash(g.user.password, current_password):
        return err("Current password is incorrect", 401)

    email = None
    if "email" in data:
        email = text(data, "email", 254).lower()
        if "@" not in email:
            return err("Enter a valid email address")

    new_password = str(data.get("new_password") or "")
    if "new_password" in data and len(new_password) < 10:
        return err("New password must be at least 10 characters")
    if email is None and "new_password" not in data:
        return err("Enter a new email or password")

    if email is not None:
        g.user.email = email
    if "new_password" in data:
        g.user.password = generate_password_hash(new_password)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return err("Email already registered", 409)
    return jsonify(email=g.user.email)


@app.get("/api/links")
@auth()
def list_links():
    query = Link.query.filter_by(user_id=g.user.id)
    q = request.args.get("q", "").strip().lower()
    if q:
        query = query.filter(db.or_(*[db.func.lower(c).contains(q, autoescape=True)
                                      for c in (Link.name, Link.url, Link.use_case)]))
    return jsonify([link.data() for link in query.order_by(Link.id.desc())])


@app.post("/api/links")
@auth()
def add_link():
    data = body()
    url = clean_url(data.get("url"))
    if not url:
        return err("Enter a valid web address")
    existing = Link.query.filter_by(user_id=g.user.id, url=url).first()
    if existing:
        name = text(data, "name", 200)
        use_case = text(data, "use_case", 500)
        collection = text(data, "collection", 80)
        if name:
            existing.name = name
        if use_case:
            existing.use_case = use_case
        if collection and collection != "Inbox":
            existing.collection = collection
        db.session.commit()
        return jsonify(existing.data()), 200
    link = Link(user_id=g.user.id, url=url,
                name=text(data, "name", 200) or urlsplit(url).hostname[:200],
                use_case=text(data, "use_case", 500),
                collection=text(data, "collection", 80) or "Inbox")
    db.session.add(link)
    db.session.commit()
    return jsonify(link.data()), 201


@app.route("/api/links/<int:link_id>", methods=["PATCH", "DELETE"])
@auth()
def change_link(link_id):
    link = Link.query.filter_by(id=link_id, user_id=g.user.id).first()
    if not link:
        return err("Link not found", 404)
    if request.method == "DELETE":
        db.session.delete(link)
        db.session.commit()
        return "", 204
    data = body()
    for key, limit in (("name", 200), ("use_case", 500), ("collection", 80)):
        if key in data:
            value = text(data, key, limit)
            if value or key == "use_case":
                setattr(link, key, value)
    if "url" in data:
        url = clean_url(data["url"])
        if not url:
            return err("Enter a valid web address")
        link.url = url
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return err("You already saved that address", 409)
    return jsonify(link.data())


@app.get("/api/admin/users")
@auth(admin=True)
def admin_users():
    rows = (db.session.query(User.id, User.email, db.func.count(Link.id))
            .outerjoin(Link).group_by(User.id, User.email))
    return jsonify([{"id": i, "email": e, "links": n} for i, e, n in rows])


with app.app_context():
    db.create_all()
    admin_email = os.environ.get("ADMIN_EMAIL", "").strip().lower()
    admin_password = os.environ.get("ADMIN_PASSWORD", "")
    if admin_email and len(admin_password) >= 12:
        admin = User.query.filter_by(email=admin_email).first() or User(email=admin_email)
        admin.password, admin.is_admin = generate_password_hash(admin_password), True
        db.session.add(admin)
        db.session.commit()
