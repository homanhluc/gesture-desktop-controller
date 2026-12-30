#!/bin/bash
# Như ./installs/run.sh nhưng không ghi toạ độ tay và không in báo cáo, giống hệt bản cài đặt: ./installs/run-prod.sh
exec "$(dirname "$0")/run.sh" --no-record "$@"
