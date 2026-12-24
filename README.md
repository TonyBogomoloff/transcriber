# Whisper · @Voice_transcript_bot

Самостоятельный проект Telegram Serverless. Сайт Digital Charity и скрипт
`../deploy.sh` не участвуют в публикации бота.

- `handlers/message` принимает /start, voice, audio и video_note. Атомарная
  отметка update_id в KV действует 48 часов и защищает от повторного запуска.
- `tasks/transcribe` скачивает файл по file_id, обновляет сообщение о ходе
  работы и разбивает длинный результат по лимиту Telegram. Ошибки провайдера
  не публикуются. Автоматического повтора платных запросов нет.
- Для обычных MP4/M4A с таблицей сэмплов в moov извлекается первая звуковая
  дорожка. Фрагментированные MP4 и редкие кодеки могут потребовать конвертации
  до отправки. Остальные поддержанные аудиофайлы передаются в OpenAI как есть.
  Ограничение Telegram на скачивание составляет 20 МБ.
- Модель OpenAI — gpt-transcribe. Отдельная база данных не нужна. Файлы и
  тексты расшифровок код не записывает в KV и логи. Доступ к управлению
  проектом позволяет прочитать ключ из KV.

## Обновление

Используй Node 24, pnpm и закреплённый в проекте @tgcloud/cli.
Работай из этой папки. При первой привязке выполни `pnpm exec tgcloud login`
с токеном из BotFather → Whisper → Serverless → CLI Access.
Не публикуй `.tgcloud/`, конфиги или токены.

Ключ `openai_voice_bonus_key` уже настроен в KV. Только при начальной настройке
передай его через закрытый stdin в `node scripts/configure.mjs`.
Скрипт проверяет ID и имя Whisper, использует разовый запуск без публикации
и не заменяет существующее значение. Обычная публикация ключ не затрагивает.

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm run status
pnpm run deploy
pnpm run status
pnpm exec tgcloud tasks
```

Сверь app6091705729, список изменений и ревизию до публикации.
При конфликте проверь разницу, не используй --force.
Если webhook не синхронизирован, сначала проверь, что старый polling
остановлен. Затем выполни `pnpm exec tgcloud webhook sync` без --drop-pending.
Проверь /start и ответ на короткую запись в Telegram.

## Возврат на Raspberry Pi

Резервная служба на Raspberry Pi — whisper_bot.service, исходники
`/home/admin/apps/cyber-canary/whisper`, ревизия 05f6fb7.
Перед переключением проверь отсутствие активных и ожидающих задач.
Сними webhook методом Bot API deleteWebhook с drop_pending_updates=false.
На Raspberry Pi выполни `sudo systemctl enable --now whisper_bot.service`.
Проверь отсутствие webhook через getWebhookInfo, состояние службы и ответ
на /start. Не синхронизируй облачный webhook при активном polling.
Не переотправляй уже обработанные записи.

[Документация Telegram Serverless](https://core.telegram.org/bots/serverless)
