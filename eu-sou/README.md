# Eu sou

App Android para escreveres coisas sobre ti, com contas protegidas por palavra-passe.

## Instalar

1. Copia `EuSou.apk` para o telemóvel (Android 8.0 ou superior).
2. Abre o ficheiro e permite "instalar apps de origem desconhecida" quando o Android pedir.

## O que faz

- **Contas**: criar conta (nome, utilizador, palavra-passe), entrar, terminar sessão, mudar palavra-passe e apagar a conta. No ecrã de entrada, o ✕ ao lado de cada conta guardada elimina-a (pede a palavra-passe dessa conta). Várias pessoas podem ter conta no mesmo telemóvel e cada uma só vê o que escreveu.
- **Esqueci-me da palavra-passe**: ao criar conta, a pessoa escreve a sua própria pergunta de segurança e a resposta. No ecrã de entrada, "Esqueci-me da palavra-passe" mostra essa pergunta e, com a resposta certa, deixa criar uma palavra-passe nova. A pergunta pode ser mudada em "A minha conta" (é aí que as contas criadas antes desta versão a definem).
- **Escrever**: entradas por tema (Eu sou, Eu sinto, Eu gosto, Eu sonho, Eu lembro, Eu agradeço), com humor em emoji, título opcional e favoritas.
- **Encontrar**: pesquisa por texto e filtros por tema ou favoritas.
- **Perfil**: frase "Eu sou…", estatísticas (entradas, palavras, dias a escrever) e gráfico dos temas.

## Privacidade

Tudo fica guardado só no telemóvel (SQLite privado da app, sem internet e sem cópia para a cloud).
As palavras-passe e as respostas de segurança são guardadas com PBKDF2-SHA256 e sal aleatório, nunca em texto simples.

## Compilar

Precisa de JDK 17+ e Android SDK (platform 35):

```
./gradlew assembleRelease
```

O APK fica em `app/build/outputs/apk/release/`. Está assinado com a chave de debug; para a Play Store troca por uma chave própria em `app/build.gradle.kts`.
