import { format, transports } from "winston";
import "winston-daily-rotate-file";

type LocalDiskLoggingConfig = {
    logDirectory: string;
    logLevel: string;
    isProduction: boolean;
};

const addLogVersion = format((info) => {
    info.logVersion = 2;
    return info;
});

const onlyAccessEntries = format((info) =>
    info.level === "http" ? info : false,
);

const createFileFormat = () =>
    format.combine(
        addLogVersion(),
        format.timestamp(),
        format.errors({ stack: true }),
        format.splat(),
        format.json(),
    );

export const createLocalDiskLogTransports = ({
    logDirectory,
    logLevel,
    isProduction,
}: LocalDiskLoggingConfig) => {
    const errorLogFileTransport = new transports.DailyRotateFile({
        level: "error",
        filename: "error-%DATE%.log",
        zippedArchive: true,
        maxSize: "10m",
        maxFiles: "60d",
        dirname: logDirectory,
        format: createFileFormat(),
    });

    const accessLogFileTransport = new transports.DailyRotateFile({
        level: "http",
        filename: "access-%DATE%.log",
        zippedArchive: true,
        maxSize: "10m",
        maxFiles: "60d",
        dirname: logDirectory,
        format: format.combine(
            onlyAccessEntries(),
            addLogVersion(),
            format.timestamp(),
            format.splat(),
            format.json(),
        ),
    });

    const consoleLogTransport = new transports.Console({
        level: logLevel,
        format: isProduction
            ? format.combine(
                  format.errors({ stack: true }),
                  format.splat(),
                  format.simple(),
              )
            : format.combine(format.colorize(), format.simple()),
    });

    return [errorLogFileTransport, accessLogFileTransport, consoleLogTransport];
};
