{{- define "classforge.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "classforge.fullname" -}}
{{- if .Values.fullnameOverride -}}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}

{{- define "classforge.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "classforge.labels" -}}
helm.sh/chart: {{ include "classforge.chart" . }}
app.kubernetes.io/name: {{ include "classforge.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end -}}

{{- define "classforge.selectorLabels" -}}
app.kubernetes.io/name: {{ include "classforge.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "classforge.configMapName" -}}
{{- printf "%s-config" (include "classforge.fullname" .) -}}
{{- end -}}

{{- define "classforge.serviceAccountName" -}}
{{- if .Values.serviceAccount.create -}}
{{- default (printf "%s-app" (include "classforge.fullname" .)) .Values.serviceAccount.name -}}
{{- else -}}
{{- default "default" .Values.serviceAccount.name -}}
{{- end -}}
{{- end -}}

{{- define "classforge.vaultTemplate" -}}
{{- $secretPath := .secretPath -}}
{{- $keys := .keys -}}
{{- printf "{{ with secret %q }}\n" $secretPath -}}
{{- range $keys }}
{{- printf "{{ with index .Data.data %q }}export %s={{ . | toJSON }}{{ end }}\n" . . -}}
{{- end -}}
{{- printf "{{ end }}\n" -}}
{{- end -}}
