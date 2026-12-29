from fastapi import APIRouter, Depends, HTTPException, Request, Response

from app.auth import (
    COOKIE_NAME,
    COOKIE_SECURE,
    authenticate_user,
    create_session,
    create_user,
    current_user,
    initialize_auth_database,
    revoke_session,
    update_user_profile,
)
from app.schemas import AuthLogin, AuthSignup, ProfileUpdate


router = APIRouter(prefix="/api/auth", tags=["authentication"])
initialize_auth_database()


def set_session_cookie(response, token, max_age):
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        max_age=max_age,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="lax",
        path="/api",
    )


@router.post("/signup")
def signup(request: AuthSignup, response: Response):
    if not request.terms_accepted:
        raise HTTPException(status_code=422, detail="Accept the terms and conditions to create an account.")
    user = create_user(
        request.full_name,
        str(request.email),
        request.phone_number,
        request.password,
        request.role,
    )
    token, max_age = create_session(user, remember_me=True)
    set_session_cookie(response, token, max_age)
    return {"user": user}


@router.post("/login")
def login(request: AuthLogin, response: Response):
    user = authenticate_user(str(request.email), request.password, request.role)
    token, max_age = create_session(user, request.remember_me)
    set_session_cookie(response, token, max_age)
    return {"user": user}


@router.get("/me")
def me(user=Depends(current_user)):
    return {"user": user}


@router.put("/me")
def update_me(request: ProfileUpdate, user=Depends(current_user)):
    return {"user": update_user_profile(user["id"], request.full_name, request.phone_number)}


@router.post("/logout")
def logout(request: Request, response: Response):
    revoke_session(request.cookies.get(COOKIE_NAME))
    response.delete_cookie(COOKIE_NAME, path="/api", httponly=True, secure=COOKIE_SECURE, samesite="lax")
    return {"status": "ok"}
