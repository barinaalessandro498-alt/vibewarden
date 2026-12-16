In {{location}} there is a secret key ({{secretType}}, preview {{masked}}) written directly in the code.

Do this:
1. Move the value into one or more server-side environment variables ({{envVar}}) and read them with `process.env` or the equivalent for the project's language and framework. The names must NOT start with NEXT_PUBLIC_, VITE_, EXPO_PUBLIC_, REACT_APP_ or PUBLIC_.
2. Add the variable names, without values, to `.env.example` and check that `.env`, `.env.local` and `.env*.local` are in `.gitignore`.
3. If the code that uses the key runs in the browser, move it into a server function (API route, server action or edge function) and have the frontend call that.
4. Look through the rest of the project for other copies of the same key and handle them the same way.

What I must do (not you): the key must be considered compromised. Explain how to rotate it: {{rotateWhere}}. Then remind me to put the new value only in `.env.local` and in the hosting's environment variables.
