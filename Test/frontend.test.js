import { describe, it, expect, beforeEach, vi } from "vitest";
import { setActivePinia, createPinia } from "pinia";
import {
  loginSchema,
  registroSchema,
  editarUsuarioSchema,
} from "../src/schemas/usuarioSchema.js";
import { useAuthStore } from "../src/stores/auth.js";
import * as usuarioApi from "@/api/usuario";

const replaceMock = vi.fn();
vi.mock("vue-router", () => ({
  useRouter: () => ({
    replace: replaceMock,
  }),
}));

vi.mock("@/api/usuario", () => ({
  loginUsuario: vi.fn(),
  obtenerPerfil: vi.fn(),
}));

const storageMock = (() => {
  let store = {};
  return {
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, value) => {
      store[key] = String(value);
    },
    removeItem: (key) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    },
  };
})();

vi.stubGlobal("sessionStorage", storageMock);

describe("Validación de esquemas Zod (usuarioSchema.js)", () => {
  it("loginSchema acepta correo y contraseña válidos", () => {
    const res = loginSchema.safeParse({
      correo: "admin@test.com",
      contrasenia: "123456",
    });
    expect(res.success).toBe(true);
  });

  it("loginSchema rechaza correo inválido o contraseña vacía", () => {
    const resCorreo = loginSchema.safeParse({
      correo: "correo-invalido",
      contrasenia: "123456",
    });
    const resPass = loginSchema.safeParse({
      correo: "admin@test.com",
      contrasenia: "",
    });
    expect(resCorreo.success).toBe(false);
    expect(resPass.success).toBe(false);
  });

  it("registroSchema exige contraseña de al menos 6 caracteres y aceptar términos", () => {
    const invalido = registroSchema.safeParse({
      nombre: "Jaqueline",
      correo: "jaque@test.com",
      contrasenia: "123",
      acceptTerms: false,
    });
    const valido = registroSchema.safeParse({
      nombre: "Jaqueline",
      correo: "jaque@test.com",
      contrasenia: "123456",
      acceptTerms: true,
    });
    expect(invalido.success).toBe(false);
    expect(valido.success).toBe(true);
  });

  it("editarUsuarioSchema permite contraseña vacía o de >= 6 caracteres", () => {
    const sinCambioPass = editarUsuarioSchema.safeParse({
      nombre: "Admin",
      correo: "admin@test.com",
      contrasenia: "",
      rol: "admin",
    });
    const passCorta = editarUsuarioSchema.safeParse({
      nombre: "Admin",
      correo: "admin@test.com",
      contrasenia: "123",
      rol: "admin",
    });
    expect(sinCambioPass.success).toBe(true);
    expect(passCorta.success).toBe(false);
  });
});

describe("Store de autenticación Pinia (stores/auth.js)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it("inicia sesión correctamente, guarda en sessionStorage y marca isAdmin", async () => {
    const expFuture = Date.now() + 3600 * 1000;
    usuarioApi.loginUsuario.mockResolvedValue({
      ok: true,
      data: {
        token: "jwt-token-123",
        tokenExpiresAt: expFuture,
        user: { id: 1, name: "Admin", email: "admin@test.com", role: "admin" },
      },
    });

    const auth = useAuthStore();
    const result = await auth.login("admin@test.com", "123456");

    expect(result.ok).toBe(true);
    expect(auth.isAuthenticated).toBe(true);
    expect(auth.isAdmin).toBe(true);
    expect(sessionStorage.getItem("token")).toBe("jwt-token-123");
  });

  it("maneja fallo de login sin guardar sesión", async () => {
    usuarioApi.loginUsuario.mockResolvedValue({
      ok: false,
      message: "Credenciales inválidas",
    });

    const auth = useAuthStore();
    const result = await auth.login("admin@test.com", "malapass");

    expect(result.ok).toBe(false);
    expect(auth.isAuthenticated).toBe(false);
    expect(sessionStorage.getItem("token")).toBeNull();
  });

  it("initAuth restaura sesión válida y limpia si el token ya expiró", () => {
    const auth = useAuthStore();


    sessionStorage.setItem("token", "old-token");
    sessionStorage.setItem("tokenExpiresAt", String(Date.now() - 1000));
    sessionStorage.setItem("usuario", JSON.stringify({ id: 2, role: "user" }));

    auth.initAuth();
    expect(auth.isAuthenticated).toBe(false);
    expect(sessionStorage.getItem("token")).toBeNull();

    sessionStorage.setItem("token", "valid-token");
    sessionStorage.setItem("tokenExpiresAt", String(Date.now() + 60000));
    sessionStorage.setItem("usuario", JSON.stringify({ id: 2, role: "user" }));

    auth.initAuth();
    expect(auth.isAuthenticated).toBe(true);
    expect(auth.userRole).toBe("user");
    expect(auth.isAdmin).toBe(false);
  });

  it("logout limpia estado, sessionStorage y redirige a login", async () => {
    const auth = useAuthStore();
    sessionStorage.setItem("token", "jwt-token-123");
    auth.token = "jwt-token-123";
    auth.user = { id: 1, role: "admin" };

    auth.logout();

    expect(auth.user).toBeNull();
    expect(auth.token).toBeNull();
    expect(sessionStorage.getItem("token")).toBeNull();
    expect(replaceMock).toHaveBeenCalledWith({ name: "login" });
  });
});